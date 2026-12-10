import * as THREE from 'three';
import { createAircraft } from './aircraft.js';

function createNameplateSprite(username, aircraftType) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);

  function redraw(name, type) {
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(11, 18, 32, 0.84)';
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(10, 10, 236, 44, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 20px "Segoe UI", Consolas, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tag = type === 'roadster' ? 'EV' : type === 'jet' ? 'JET' : type === 'seaplane' ? 'SEA' : 'PROP';
    ctx.fillText(`${name} · ${tag}`, 128, 33);
    tex.needsUpdate = true;
  }

  redraw(username, aircraftType);
  return { sprite, redraw, tex, mat };
}

export function createMultiplayerManager({ scene, onStatusChange }) {
  const remoteGroup = new THREE.Group();
  scene.add(remoteGroup);

  const remotes = new Map(); // id -> remote entry
  let ws = null;
  let myId = null;
  let connected = false;
  let reconnectTimer = null;
  let lastSendTime = 0;

  let localIdentity = {
    username: 'Pilot',
    aircraftType: 'cessna',
    airportId: 'KSKY',
  };

  function emitStatus() {
    let activeRemoteCount = 0;
    for (const r of remotes.values()) {
      if (!r.inHangar) activeRemoteCount += 1;
    }
    onStatusChange?.({
      connected,
      myId,
      remoteCount: remotes.size,
      activeRemoteCount,
    });
  }

  function removeRemote(id) {
    const entry = remotes.get(id);
    if (!entry) return;
    remoteGroup.remove(entry.aircraft.mesh);
    remoteGroup.remove(entry.nameplate.sprite);
    entry.nameplate.tex.dispose();
    entry.nameplate.mat.dispose();
    remotes.delete(id);
    emitStatus();
  }

  function clearAllRemotes() {
    for (const id of Array.from(remotes.keys())) {
      removeRemote(id);
    }
  }

  function upsertRemoteState(p) {
    if (!p || !p.id || p.id === myId) return;
    let entry = remotes.get(p.id);

    if (!entry) {
      const aircraft = createAircraft(p.aircraftType || 'cessna', { isRemote: true });
      const nameplate = createNameplateSprite(p.username || 'Pilot', p.aircraftType || 'cessna');
      remoteGroup.add(aircraft.mesh);
      remoteGroup.add(nameplate.sprite);

      const pos = new THREE.Vector3(p.x || 0, p.y || 0, p.z || 0);
      const quat = new THREE.Quaternion(p.qx || 0, p.qy || 0, p.qz || 0, p.qw ?? 1);
      aircraft.mesh.position.copy(pos);
      aircraft.mesh.quaternion.copy(quat);

      entry = {
        id: p.id,
        username: p.username || 'Pilot',
        aircraftType: p.aircraftType || 'cessna',
        inHangar: Boolean(p.inHangar),
        aircraft,
        nameplate,
        pos,
        quat,
        targetPos: pos.clone(),
        targetQuat: quat.clone(),
        velocity: new THREE.Vector3(p.vx || 0, p.vy || 0, p.vz || 0),
        lastPacketAt: performance.now(),
        simState: {
          crashed: Boolean(p.crashed),
          sinking: Boolean(p.sinking),
          engineOn: Boolean(p.engineOn),
          throttle: p.throttle || 0,
          rpm: p.engineOn ? 680 + (p.throttle || 0) * 1920 : 0,
          flapAngle: p.flapAngle || 0,
          gearDeploy: p.gearDeploy ?? 1,
          vtolInput: p.vtolInput || 0,
          rollInput: 0,
          pitchInput: 0,
          rudderInput: 0,
          airspeedKnots: p.airspeedKnots || 0,
          headingDeg: p.headingDeg || 360,
          altitudeFeet: p.altitudeFeet || 0,
          onGround: false,
          onWater: false,
          leftWingClipped: Boolean(p.leftWingClipped),
          rightWingClipped: Boolean(p.rightWingClipped),
          leftTailClipped: Boolean(p.leftTailClipped),
          rightTailClipped: Boolean(p.rightTailClipped),
          vTailClipped: Boolean(p.vTailClipped),
        },
      };
      remotes.set(p.id, entry);
    }

    if (p.aircraftType && p.aircraftType !== entry.aircraftType) {
      remoteGroup.remove(entry.aircraft.mesh);
      entry.aircraftType = p.aircraftType;
      entry.aircraft = createAircraft(p.aircraftType, { isRemote: true });
      entry.aircraft.mesh.position.copy(entry.pos);
      entry.aircraft.mesh.quaternion.copy(entry.quat);
      remoteGroup.add(entry.aircraft.mesh);
      entry.nameplate.redraw(p.username || entry.username, entry.aircraftType);
    }

    if (p.username && p.username !== entry.username) {
      entry.username = p.username;
      entry.nameplate.redraw(entry.username, entry.aircraftType);
    }

    entry.inHangar = Boolean(p.inHangar);
    entry.targetPos.set(p.x || 0, p.y || 0, p.z || 0);
    entry.targetQuat.set(p.qx || 0, p.qy || 0, p.qz || 0, p.qw ?? 1).normalize();
    entry.velocity.set(p.vx || 0, p.vy || 0, p.vz || 0);
    entry.lastPacketAt = performance.now();

    const s = entry.simState;
    s.crashed = Boolean(p.crashed);
    s.sinking = Boolean(p.sinking);
    s.engineOn = Boolean(p.engineOn);
    s.throttle = p.throttle || 0;
    s.rpm = s.engineOn ? 680 + s.throttle * 1920 : 0;
    s.flapAngle = p.flapAngle || 0;
    s.gearDeploy = p.gearDeploy ?? 1;
    s.vtolInput = p.vtolInput || 0;
    s.airspeedKnots = p.airspeedKnots || 0;
    s.headingDeg = p.headingDeg || 360;
    s.altitudeFeet = p.altitudeFeet || 0;
    s.leftWingClipped = Boolean(p.leftWingClipped);
    s.rightWingClipped = Boolean(p.rightWingClipped);
    s.leftTailClipped = Boolean(p.leftTailClipped);
    s.rightTailClipped = Boolean(p.rightTailClipped);
    s.vTailClipped = Boolean(p.vTailClipped);
  }

  function handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (_) {
      return;
    }

    if (msg.type === 'welcome') {
      myId = msg.id;
      clearAllRemotes();
      if (Array.isArray(msg.players)) {
        for (const p of msg.players) {
          upsertRemoteState(p);
        }
      }
      sendJoin();
      emitStatus();
    } else if (msg.type === 'snapshot') {
      const seen = new Set();
      if (Array.isArray(msg.players)) {
        for (const p of msg.players) {
          if (p.id !== myId) {
            seen.add(p.id);
            upsertRemoteState(p);
          }
        }
      }
      for (const id of Array.from(remotes.keys())) {
        if (!seen.has(id)) {
          removeRemote(id);
        }
      }
      emitStatus();
    } else if (msg.type === 'player_left') {
      removeRemote(msg.id);
    }
  }

  function sendJoin() {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'join',
        username: localIdentity.username,
        aircraftType: localIdentity.aircraftType,
        airportId: localIdentity.airportId,
      })
    );
  }

  function connect() {
    if (!window.location.host || window.location.protocol === 'file:') {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      ws = new WebSocket(url);
    } catch (_) {
      scheduleReconnect();
      return;
    }

    ws.addEventListener('open', () => {
      connected = true;
      sendJoin();
      emitStatus();
    });

    ws.addEventListener('message', (e) => {
      handleMessage(e.data);
    });

    ws.addEventListener('close', () => {
      connected = false;
      myId = null;
      clearAllRemotes();
      emitStatus();
      scheduleReconnect();
    });

    ws.addEventListener('error', () => {
      // Close event handles cleanup & reconnect
    });
  }

  function scheduleReconnect() {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, 3000);
  }

  function setLocalIdentity({ username, aircraftType, airportId }) {
    if (username !== undefined) localIdentity.username = username;
    if (aircraftType !== undefined) localIdentity.aircraftType = aircraftType;
    if (airportId !== undefined) localIdentity.airportId = airportId;
    sendJoin();
  }

  function sendState(state, { username, inHangar }) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    const minInterval = inHangar ? 250 : 40; // 25 Hz in flight, 4 Hz in hangar
    if (now - lastSendTime < minInterval) return;
    lastSendTime = now;

    ws.send(
      JSON.stringify({
        type: 'state',
        username,
        aircraftType: state.aircraftType,
        inHangar,
        x: Number(state.position.x.toFixed(2)),
        y: Number(state.position.y.toFixed(2)),
        z: Number(state.position.z.toFixed(2)),
        qx: Number(state.quaternion.x.toFixed(4)),
        qy: Number(state.quaternion.y.toFixed(4)),
        qz: Number(state.quaternion.z.toFixed(4)),
        qw: Number(state.quaternion.w.toFixed(4)),
        vx: Number(state.velocity.x.toFixed(2)),
        vy: Number(state.velocity.y.toFixed(2)),
        vz: Number(state.velocity.z.toFixed(2)),
        airspeedKnots: state.airspeedKnots,
        headingDeg: state.headingDeg,
        altitudeFeet: state.altitudeFeet,
        throttle: Number(state.throttle.toFixed(3)),
        engineOn: state.engineOn,
        flapAngle: Number(state.flapAngle.toFixed(1)),
        gearDeploy: Number(state.gearDeploy.toFixed(2)),
        vtolInput: state.vtolInput,
        crashed: state.crashed,
        sinking: state.sinking,
        leftWingClipped: state.leftWingClipped,
        rightWingClipped: state.rightWingClipped,
        leftTailClipped: state.leftTailClipped,
        rightTailClipped: state.rightTailClipped,
        vTailClipped: state.vTailClipped,
      })
    );
  }

  function update(dt, elapsed, localPosition) {
    const now = performance.now();
    const posBlend = 1 - Math.exp(-14 * dt);
    const rotBlend = 1 - Math.exp(-16 * dt);

    for (const r of remotes.values()) {
      const visible = !r.inHangar;
      r.aircraft.mesh.visible = visible && !r.simState.crashed;
      r.nameplate.sprite.visible = visible;
      if (!visible) continue;

      // Extrapolate slightly from last packet using velocity, then smooth
      const packetAge = Math.min(0.18, Math.max(0, (now - r.lastPacketAt) / 1000));
      const predX = r.targetPos.x + r.velocity.x * packetAge;
      const predY = r.targetPos.y + r.velocity.y * packetAge;
      const predZ = r.targetPos.z + r.velocity.z * packetAge;

      r.pos.x += (predX - r.pos.x) * posBlend;
      r.pos.y += (predY - r.pos.y) * posBlend;
      r.pos.z += (predZ - r.pos.z) * posBlend;
      r.quat.slerp(r.targetQuat, rotBlend);

      r.aircraft.mesh.position.copy(r.pos);
      r.aircraft.mesh.quaternion.copy(r.quat);
      r.aircraft.updateVisuals(r.simState, dt, elapsed, null);

      const dist = localPosition ? r.pos.distanceTo(localPosition) : 50;
      const labelScale = Math.max(5.5, Math.min(60, dist * 0.045));
      r.nameplate.sprite.position.set(r.pos.x, r.pos.y + Math.max(2.6, dist * 0.015), r.pos.z);
      r.nameplate.sprite.scale.set(labelScale * 2.4, labelScale * 0.6, 1);
    }
  }

  function getRemotePlanes() {
    const list = [];
    for (const r of remotes.values()) {
      if (r.inHangar) continue;
      list.push({
        id: r.id,
        username: r.username,
        aircraftType: r.aircraftType,
        x: r.pos.x,
        z: r.pos.z,
        headingDeg: r.simState.headingDeg,
        altitudeFeet: r.simState.altitudeFeet,
        airspeedKnots: r.simState.airspeedKnots,
        crashed: r.simState.crashed,
      });
    }
    return list;
  }

  connect();

  return {
    setLocalIdentity,
    sendState,
    update,
    getRemotePlanes,
    isConnected: () => connected,
  };
}
