import * as THREE from 'three';
import { createAircraft } from './aircraft.js';
import { createControls } from './controls.js';
import { createEffectsManager } from './effects.js';
import { createHud } from './hud.js';
import { createMapModal } from './mapModal.js';
import { createMultiplayerManager } from './multiplayer.js';
import { createNavigationManager } from './navigation.js';
import { createFlightPhysics } from './physics.js';
import { createWorld } from './world.js';
import { AIRPORTS } from './worldData.js';

const CAMERA_MODES = ['CHASE', 'COCKPIT', 'WIDE'];

function init() {
  const canvas = document.getElementById('sim-canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    logarithmicDepthBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8bc6ec);
  scene.fog = new THREE.FogExp2(0x9bd0ef, 0.000055);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 36000);

  // Lighting: Sky hemisphere + Sunlight with dynamic shadow frustum tracking the aircraft
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f5e36, 0.72);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5e0, 2.2);
  sunLight.position.set(220, 320, 140);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 900;
  const shadowSpan = 160;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // World, Aircraft, Physics, Effects
  const world = createWorld(scene);
  let selectedAircraftType = 'cessna';
  let selectedAirportId = AIRPORTS[0].id;
  let aircraft = createAircraft(selectedAircraftType);
  scene.add(aircraft.mesh);

  const physics = createFlightPhysics(selectedAircraftType);
  const effects = createEffectsManager(scene);
  const nav = createNavigationManager();

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let screenDownPos = null;

  let hangarOpen = true;
  let cameraModeIndex = 0;
  const DEFAULT_WIDE_YAW = 0.34;
  const DEFAULT_WIDE_PITCH = 0.22;
  const DEFAULT_COCKPIT_PITCH = -0.12;
  const WIDE_DIST = 20.0;
  let wideYaw = DEFAULT_WIDE_YAW;
  let widePitch = DEFAULT_WIDE_PITCH;
  let cockpitYaw = 0;
  let cockpitPitch = DEFAULT_COCKPIT_PITCH;
  let cameraShake = 0;

  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const camOffset = new THREE.Vector3(0, 3.3, 12.2);
  const lookOffset = new THREE.Vector3(0, 0.9, -16);
  const desiredCamPos = new THREE.Vector3();
  const desiredCamLook = new THREE.Vector3();
  const desiredOffset = new THREE.Vector3();
  const desiredLookOffset = new THREE.Vector3();
  const sunOffset = new THREE.Vector3(220, 320, 140);
  const wingPosTemp = new THREE.Vector3();
  const wingQuatTemp = new THREE.Quaternion();

  function resetWideCamera() {
    wideYaw = DEFAULT_WIDE_YAW;
    widePitch = DEFAULT_WIDE_PITCH;
  }

  function resetCockpitCamera() {
    cockpitYaw = 0;
    cockpitPitch = DEFAULT_COCKPIT_PITCH;
  }

  function resetActiveCameraView() {
    const mode = CAMERA_MODES[cameraModeIndex];
    if (mode === 'WIDE') {
      resetWideCamera();
    } else if (mode === 'COCKPIT') {
      resetCockpitCamera();
    }
  }

  function resetSimulation() {
    controls.resetStick();
    resetWideCamera();
    resetCockpitCamera();
    cameraShake = 0;
    effects.clear();
    physics.reset();
    world.preloadAround(physics.state.position.x, physics.state.position.z);
    aircraft.mesh.position.copy(physics.state.position);
    aircraft.mesh.quaternion.copy(physics.state.quaternion);
    const navTelemetry = nav.getTelemetry(physics.state.position, physics.state.airspeedKnots);
    aircraft.updateVisuals(physics.state, 0, 0, navTelemetry);
    snapCamera();
  }

  function selectAircraft(type) {
    if (type === selectedAircraftType && aircraft.type === type) return;
    selectedAircraftType = type;
    scene.remove(aircraft.mesh);
    aircraft = createAircraft(type);
    scene.add(aircraft.mesh);
    physics.setAircraftType(type);
    hud.setSelectedAircraft(type);
    multiplayer.setLocalIdentity({ aircraftType: type });
    resetSimulation();
  }

  function selectAirport(airportId) {
    if (airportId === selectedAirportId) return;
    selectedAirportId = physics.setSpawnAirport(airportId);
    hud.setSelectedAirport(selectedAirportId);
    multiplayer.setLocalIdentity({ airportId: selectedAirportId });
    resetSimulation();
  }

  function setHangarOpen(open) {
    hangarOpen = open;
    if (open) {
      mapModal.close();
    }
    hud.setHangarOpen(open);
    if (!open) {
      multiplayer.setLocalIdentity({
        username: hud.getUsername(),
        aircraftType: selectedAircraftType,
        airportId: selectedAirportId,
      });
      resetSimulation();
    } else {
      controls.resetStick();
      effects.clear();
      physics.reset();
      aircraft.mesh.position.copy(physics.state.position);
      aircraft.mesh.quaternion.copy(physics.state.quaternion);
      const navTelemetry = nav.getTelemetry(physics.state.position, physics.state.airspeedKnots);
      aircraft.updateVisuals(physics.state, 0, 0, navTelemetry);
    }
  }

  const mapModal = createMapModal({
    nav,
    onOpenChange: (open) => {
      hud.setMapOpen(open);
    },
  });

  const hud = createHud({
    onHangarClick: () => setHangarOpen(!hangarOpen),
    onMapClick: () => !hangarOpen && mapModal.toggle(),
    onSelectAircraft: selectAircraft,
    onSelectAirport: selectAirport,
    onUsernameChange: (username) => multiplayer.setLocalIdentity({ username }),
    onLaunchHangar: () => setHangarOpen(false),
    onCameraClick: cycleCamera,
    onResetCamClick: resetActiveCameraView,
    onMouseModeClick: () => controls.togglePointerLock(),
    onMouseControlClick: () => controls.toggleMouseControl(),
    onInvertYClick: () => {
      const inverted = controls.toggleInvertPitch();
      hud.setInvertYLabel(inverted);
    },
    onResetClick: resetSimulation,
  });

  const controls = createControls({
    canvas,
    onToggleEngine: () => !hangarOpen && physics.toggleEngine(),
    onCycleFlaps: () => !hangarOpen && physics.cycleFlaps(),
    onToggleGear: () => !hangarOpen && physics.toggleGear(),
    onCycleCamera: () => !hangarOpen && cycleCamera(),
    onResetWideCamera: () => !hangarOpen && resetActiveCameraView(),
    onToggleMap: () => !hangarOpen && mapModal.toggle(),
    isMapOpen: () => mapModal.isOpen(),
    onReset: () => !hangarOpen && resetSimulation(),
    onToggleHelp: () => hud.toggleHelp(),
    onPointerLockChange: (locked) => hud.setMouseModeLabel(locked),
    onMouseControlChange: (enabled) => hud.setMouseControlLabel(enabled),
  });

  function raycastCockpitScreen(clientX, clientY) {
    if (
      hangarOpen ||
      mapModal.isOpen() ||
      controls.isPointerLocked() ||
      CAMERA_MODES[cameraModeIndex] !== 'COCKPIT' ||
      !aircraft.interactiveScreenMesh ||
      !aircraft.interactiveDisplay
    ) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObject(aircraft.interactiveScreenMesh, false);
    return hits.length > 0 ? hits[0] : null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    screenDownPos = { x: e.clientX, y: e.clientY };
  });

  canvas.addEventListener('pointermove', (e) => {
    const hit = raycastCockpitScreen(e.clientX, e.clientY);
    if (hit && aircraft.interactiveDisplay) {
      const overInteractive = aircraft.interactiveDisplay.handleHover(hit.uv);
      canvas.style.cursor = overInteractive ? 'pointer' : 'crosshair';
    } else {
      aircraft.interactiveDisplay?.handleHover(null);
      canvas.style.cursor = 'crosshair';
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || !screenDownPos) return;
    const moved = Math.hypot(e.clientX - screenDownPos.x, e.clientY - screenDownPos.y);
    screenDownPos = null;
    if (moved > 8) return;

    const hit = raycastCockpitScreen(e.clientX, e.clientY);
    if (hit && aircraft.interactiveDisplay) {
      aircraft.interactiveDisplay.handleClick(hit.uv, nav, () => mapModal.open());
    }
  });

  const multiplayer = createMultiplayerManager({
    scene,
    onStatusChange: (status) => hud.setMultiplayerStatus(status),
  });

  hud.setCameraLabel(CAMERA_MODES[cameraModeIndex]);
  hud.setSelectedAircraft(selectedAircraftType);
  hud.setSelectedAirport(selectedAirportId);
  hud.setHangarOpen(hangarOpen);
  multiplayer.setLocalIdentity({
    username: hud.getUsername(),
    aircraftType: selectedAircraftType,
    airportId: selectedAirportId,
  });

  function cycleCamera() {
    cameraModeIndex = (cameraModeIndex + 1) % CAMERA_MODES.length;
    hud.setCameraLabel(CAMERA_MODES[cameraModeIndex]);
  }

  function computeCameraTargets(elapsed = 0) {
    const { position, quaternion, crashed, sinking } = physics.state;
    const mode = CAMERA_MODES[cameraModeIndex];

    if (hangarOpen) {
      const angle = elapsed * 0.28 + 0.65;
      const dist = 13.5;
      desiredCamPos.set(
        position.x + Math.sin(angle) * dist,
        position.y + 2.8,
        position.z + Math.cos(angle) * dist
      );
      desiredCamLook.set(position.x, position.y - 1.35, position.z);
      return;
    }

    if (crashed || sinking) {
      // External site view above water/terrain so explosions & sinking remain clearly visible
      desiredCamPos.set(position.x + 12, Math.max(-1.2, position.y + 7.5), position.z + 15);
      desiredCamLook.copy(position).add(new THREE.Vector3(0, 0.8, 0));
      return;
    }

    if (mode === 'COCKPIT') {
      const eyeX = selectedAircraftType === 'roadster' ? -0.42 : 0;
      const eyeY = selectedAircraftType === 'jet' ? 0.56 : selectedAircraftType === 'roadster' ? 0.54 : 0.5;
      const eyeZ = selectedAircraftType === 'jet' ? -0.34 : selectedAircraftType === 'roadster' ? -0.05 : -0.26;
      const cosP = Math.cos(cockpitPitch);
      const lookX = eyeX + Math.sin(cockpitYaw) * cosP * 30;
      const lookY = eyeY + Math.sin(cockpitPitch) * 30;
      const lookZ = eyeZ - Math.cos(cockpitYaw) * cosP * 30;

      desiredCamPos.set(eyeX, eyeY, eyeZ).applyQuaternion(quaternion).add(position);
      desiredCamLook.set(lookX, lookY, lookZ).applyQuaternion(quaternion).add(position);
    } else if (mode === 'WIDE') {
      const horizDist = WIDE_DIST * Math.cos(widePitch);
      const ox = Math.sin(wideYaw) * horizDist;
      const oy = Math.sin(widePitch) * WIDE_DIST;
      const oz = Math.cos(wideYaw) * horizDist;
      desiredCamPos.set(ox, oy, oz).applyQuaternion(quaternion).add(position);
      desiredCamLook.set(0, 0.5, -6).applyQuaternion(quaternion).add(position);
    } else {
      // CHASE
      desiredCamPos.set(0, 3.3, 12.2).applyQuaternion(quaternion).add(position);
      desiredCamLook.set(0, 0.9, -16).applyQuaternion(quaternion).add(position);
    }
  }

  function snapCamera() {
    computeCameraTargets();
    camPos.copy(desiredCamPos);
    camLook.copy(desiredCamLook);
    camOffset.copy(desiredCamPos).sub(physics.state.position);
    lookOffset.copy(desiredCamLook).sub(physics.state.position);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  snapCamera();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    const input = controls.update(dt);
    if (!hangarOpen) {
      physics.step(dt, input);
      nav.update(physics.state.position);
    }

    const mode = CAMERA_MODES[cameraModeIndex];
    if (!hangarOpen && !mapModal.isOpen() && mode === 'WIDE') {
      wideYaw += input.camPanX * 1.55 * dt;
      widePitch = Math.max(-0.22, Math.min(1.25, widePitch + input.camPanY * 1.15 * dt));
    } else if (!hangarOpen && !mapModal.isOpen() && mode === 'COCKPIT') {
      cockpitYaw = Math.max(-2.25, Math.min(2.25, cockpitYaw + input.camPanX * 1.85 * dt));
      cockpitPitch = Math.max(-0.48, Math.min(0.65, cockpitPitch + input.camPanY * 1.25 * dt));
    }

    const { state } = physics;
    const navTelemetry = nav.getTelemetry(state.position, state.airspeedKnots);
    aircraft.mesh.position.copy(state.position);
    aircraft.mesh.quaternion.copy(state.quaternion);

    const events = physics.drainEvents();
    for (const ev of events) {
      if (ev.type === 'wingClip') {
        aircraft.getWingWorldTransform(ev.side, wingPosTemp, wingQuatTemp);
        effects.spawnWingClip(ev.side, wingPosTemp, wingQuatTemp, state.velocity, aircraft.type);
        cameraShake = Math.max(cameraShake, 0.35);
      } else if (ev.type === 'tailClip') {
        aircraft.getTailWorldTransform(ev.part, wingPosTemp, wingQuatTemp);
        effects.spawnTailClip(ev.part, wingPosTemp, wingQuatTemp, state.velocity, aircraft.type);
        cameraShake = Math.max(cameraShake, 0.28);
      } else if (ev.type === 'waterSplash') {
        effects.spawnWaterSplash(ev.position, ev.velocity, ev.heavy);
        if (ev.heavy) cameraShake = Math.max(cameraShake, 0.45);
      } else if (ev.type === 'waterSpray') {
        effects.spawnWaterSpray(ev.position, ev.velocity);
      } else if (ev.type === 'explode') {
        effects.spawnExplosion(ev.position, ev.velocity);
        cameraShake = 0.85;
      }
    }

    const remotePlanes = multiplayer.getRemotePlanes();
    multiplayer.sendState(state, {
      username: hud.getUsername(),
      inHangar: hangarOpen,
    });
    multiplayer.update(dt, elapsed, state.position);

    aircraft.updateVisuals(state, dt, elapsed, navTelemetry, remotePlanes);
    effects.update(dt);
    world.update(dt, elapsed, state.position);

    // Keep sunlight shadow box centered near aircraft
    sunLight.position.copy(state.position).add(sunOffset);
    sunLight.target.position.copy(state.position);

    // Smooth camera tracking (offset-relative so 800-1200 KTS never outruns the chase camera!)
    computeCameraTargets(elapsed);
    if (!hangarOpen && mode === 'COCKPIT' && !state.crashed && !state.sinking) {
      camPos.copy(desiredCamPos);
      camLook.copy(desiredCamLook);
      camOffset.copy(desiredCamPos).sub(state.position);
      lookOffset.copy(desiredCamLook).sub(state.position);
      camera.up.set(0, 1, 0).applyQuaternion(state.quaternion);
    } else {
      const posSmooth = 1 - Math.exp(-9.0 * dt);
      const lookSmooth = 1 - Math.exp(-13 * dt);
      desiredOffset.copy(desiredCamPos).sub(state.position);
      desiredLookOffset.copy(desiredCamLook).sub(state.position);
      camOffset.lerp(desiredOffset, posSmooth);
      lookOffset.lerp(desiredLookOffset, lookSmooth);
      camPos.copy(state.position).add(camOffset);
      camLook.copy(state.position).add(lookOffset);
      camera.up.set(0, 1, 0);
    }

    camera.position.copy(camPos);
    if (cameraShake > 0.005) {
      camera.position.x += (Math.random() - 0.5) * cameraShake;
      camera.position.y += (Math.random() - 0.5) * cameraShake;
      camera.position.z += (Math.random() - 0.5) * cameraShake;
      cameraShake *= Math.exp(-4.5 * dt);
    } else {
      cameraShake = 0;
    }
    camera.lookAt(camLook);

    hud.update(state, navTelemetry, remotePlanes);
    mapModal.render(state, navTelemetry, remotePlanes);
    renderer.render(scene, camera);
  }

  animate();
}

init();
