import * as THREE from 'three';
import { hitTestMapTarget, renderNavMap } from './mapRenderer.js';
import { WORLD_CENTER_X, WORLD_CENTER_Z } from './worldData.js';

const W = 512;
const H = 312;
const CX = W * 0.5;
const CY = H * 0.5 + 8;
const PX_PER_DEG = 3.2;

export function createCockpitPfdDisplay() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  function drawHorizon(state) {
    ctx.save();
    const clipX = 112;
    const clipY = 38;
    const clipW = W - 224;
    const clipH = H - 72;
    ctx.beginPath();
    ctx.rect(clipX, clipY, clipW, clipH);
    ctx.clip();

    const maxPitch = state.maxHudPitchDeg || 30;
    const maxShift = maxPitch * PX_PER_DEG + 24;
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate((state.rollDeg * Math.PI) / 180);
    const pitchShift = Math.max(-maxShift, Math.min(maxShift, state.pitchDeg * PX_PER_DEG));
    ctx.translate(0, pitchShift);

    const skyGrad = ctx.createLinearGradient(0, -420, 0, 0);
    skyGrad.addColorStop(0, '#0369a1');
    skyGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-320, -480, 640, 480);

    const gndGrad = ctx.createLinearGradient(0, 0, 0, 420);
    gndGrad.addColorStop(0, '#78350f');
    gndGrad.addColorStop(1, '#451a03');
    ctx.fillStyle = gndGrad;
    ctx.fillRect(-320, 0, 640, 480);

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-260, 0);
    ctx.lineTo(260, 0);
    ctx.stroke();

    ctx.font = '700 12px Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';

    for (let deg = -maxPitch; deg <= maxPitch; deg += 5) {
      if (deg === 0) continue;
      const y = -deg * PX_PER_DEG;
      const isMajor = deg % 10 === 0;
      const halfW = isMajor ? 34 : 15;

      ctx.lineWidth = isMajor ? 2 : 1.3;
      ctx.beginPath();
      ctx.moveTo(-halfW, y);
      ctx.lineTo(halfW, y);
      ctx.stroke();

      if (isMajor) {
        const label = deg > 0 ? `+${deg}` : String(deg);
        ctx.textAlign = 'right';
        ctx.fillText(label, -halfW - 6, y);
        ctx.textAlign = 'left';
        ctx.fillText(label, halfW + 6, y);
      }
    }
    ctx.restore();

    const arcR = 96;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.8)';
    ctx.font = '700 10px Consolas, monospace';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let deg = -30; deg <= 30; deg += 5) {
      const rad = ((deg - 90) * Math.PI) / 180;
      const isMajor = deg % 10 === 0;
      const rIn = arcR;
      const rOut = deg === 0 ? arcR + 10 : isMajor ? arcR + 8 : arcR + 4.5;

      ctx.lineWidth = isMajor ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(rad) * rIn, CY + Math.sin(rad) * rIn);
      ctx.lineTo(CX + Math.cos(rad) * rOut, CY + Math.sin(rad) * rOut);
      ctx.stroke();

      if (Math.abs(deg) === 15 || Math.abs(deg) === 30) {
        const rTxt = rOut + 9;
        ctx.fillText(String(Math.abs(deg)), CX + Math.cos(rad) * rTxt, CY + Math.sin(rad) * rTxt);
      }
    }

    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate((-state.rollDeg * Math.PI) / 180);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(0, -arcR + 1);
    ctx.lineTo(-5.5, -arcR + 10);
    ctx.lineTo(5.5, -arcR + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#f59e0b';
    ctx.fillStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(CX - 26, CY);
    ctx.lineTo(CX - 8, CY);
    ctx.moveTo(CX + 8, CY);
    ctx.lineTo(CX + 26, CY);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(CX, CY, 3.5, 0, Math.PI * 2);
    ctx.fill();

    const yx = CX + state.rollInput * 56;
    const yy = CY + state.pitchInput * 56;
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(yx, yy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function render(state, navTelemetry) {
    ctx.fillStyle = '#09111e';
    ctx.fillRect(0, 0, W, H);

    drawHorizon(state);

    ctx.fillStyle = 'rgba(11, 18, 32, 0.94)';
    ctx.fillRect(0, 38, 112, H - 72);
    ctx.fillRect(W - 112, 38, 112, H - 72);

    ctx.strokeStyle = 'rgba(148, 179, 214, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(112, 38, W - 224, H - 72);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, 38);
    ctx.fillStyle = navTelemetry?.hasRoute ? '#38bdf8' : '#8ea4be';
    ctx.font = '700 11px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const topNavTxt = navTelemetry?.hasRoute
      ? `DST ${navTelemetry.activeWaypoint.label} ${navTelemetry.legDistanceNm.toFixed(1)}NM`
      : `RWY ${state.runwayDistanceNm.toFixed(1)} NM`;
    ctx.fillText(topNavTxt, 12, 19);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(CX - 46, 5, 92, 28);
    ctx.strokeStyle = '#38bdf8';
    ctx.strokeRect(CX - 46, 5, 92, 28);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 16px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${String(state.headingDeg).padStart(3, '0')}°`, CX, 19);

    ctx.fillStyle = state.sinking ? '#ef4444' : state.onGround ? '#22c55e' : '#38bdf8';
    ctx.font = '700 11px Consolas, monospace';
    ctx.textAlign = 'right';
    const modeTxt = state.crashed
      ? 'CRASHED'
      : state.sinking
        ? 'SINKING'
        : state.onWater
          ? 'ON WATER'
          : state.onGround
            ? state.onPaved
              ? 'ON RWY'
              : 'TERRAIN'
            : `${state.aglFeet} FT AGL`;
    ctx.fillText(modeTxt, W - 12, 19);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#8ea4be';
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText('IAS', 14, 62);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 32px Consolas, monospace';
    ctx.fillText(String(state.airspeedKnots), 14, 92);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText('KTS', 14, 114);

    ctx.fillStyle = '#8ea4be';
    ctx.fillText('THR', 14, 152);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 18px Consolas, monospace';
    ctx.fillText(`${Math.round(state.throttle * 100)}%`, 14, 174);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(14, 190, 82, 8);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(14, 190, 82 * state.throttle, 8);

    ctx.fillStyle = '#8ea4be';
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText(`RPM ${Math.round(state.rpm)}`, 14, 218);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#8ea4be';
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText('ALT', W - 14, 62);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 30px Consolas, monospace';
    ctx.fillText(String(state.altitudeFeet), W - 14, 92);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText('FT', W - 14, 114);

    ctx.fillStyle = '#8ea4be';
    ctx.fillText('V/S', W - 14, 152);
    const vsSign = state.verticalSpeedFpm > 0 ? '+' : '';
    ctx.fillStyle = state.verticalSpeedFpm < -800 ? '#f59e0b' : '#f8fafc';
    ctx.font = '700 18px Consolas, monospace';
    ctx.fillText(`${vsSign}${state.verticalSpeedFpm}`, W - 14, 174);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 10px Consolas, monospace';
    ctx.fillText('FPM', W - 14, 192);

    const pRound = Math.round(state.pitchDeg);
    const bRound = Math.round(-state.rollDeg);
    const pSign = pRound > 0 ? '+' : '';
    const bDir = bRound > 0 ? 'R' : bRound < 0 ? 'L' : '';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText(`P${pSign}${pRound}° B${bDir}${Math.abs(bRound)}°`, W - 14, 220);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, H - 34, W, 34);
    ctx.textAlign = 'left';
    ctx.font = '700 12px Consolas, monospace';

    ctx.fillStyle = state.engineOn ? '#22c55e' : '#64748b';
    ctx.fillText(`ENG ${state.engineOn ? 'ON' : 'OFF'}`, 14, H - 17);

    ctx.fillStyle = state.targetFlapAngle > 0 ? '#f59e0b' : '#cbd5e1';
    ctx.fillText(`FLAP ${state.targetFlapAngle}°`, 94, H - 17);

    const inTransit = Math.abs(state.gearDeploy - (state.gearDown ? 1 : 0)) > 0.03;
    ctx.fillStyle = inTransit ? '#f59e0b' : state.gearDown ? '#22c55e' : '#94a3b8';
    ctx.fillText(`GEAR ${inTransit ? 'TRN' : state.gearDown ? 'DN' : 'UP'}`, 184, H - 17);

    ctx.textAlign = 'right';
    if (state.stalling) {
      ctx.fillStyle = '#ef4444';
      ctx.fillText('STALL', W - 14, H - 17);
    } else if (state.bounceTimer > 0) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillText(`${state.bounceLabel}`, W - 14, H - 17);
    } else if (state.leftWingClipped || state.rightWingClipped) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillText('WING DMG', W - 14, H - 17);
    } else if (state.leftTailClipped || state.rightTailClipped || state.vTailClipped) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillText('TAIL DMG', W - 14, H - 17);
    } else if (state.brakes && state.onGround) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('BRAKES', W - 14, H - 17);
    }

    texture.needsUpdate = true;
  }

  return { texture, render };
}

/**
 * Interactive second cockpit panel (MFD Navigation Map) for Cessna, Seaplane, and Jet.
 */
export function createCockpitMfdDisplay() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const zoomLevels = [85, 36, 16]; // meters per pixel
  let zoomIdx = 1;
  let followPlane = true;
  let lastProjector = null;
  let hoverButtonId = null;

  const mapRect = { x: 0, y: 34, w: W, h: H - 72 };
  const buttons = [
    { id: 'KSKY', label: 'KSKY', x: 6, y: H - 32, w: 46, h: 26 },
    { id: 'KVTX', label: 'KVTX', x: 56, y: H - 32, w: 46, h: 26 },
    { id: 'KCRN', label: 'KCRN', x: 106, y: H - 32, w: 46, h: 26 },
    { id: 'KAZR', label: 'KAZR', x: 156, y: H - 32, w: 46, h: 26 },
    { id: 'MODE', label: 'DIR', x: 208, y: H - 32, w: 48, h: 26 },
    { id: 'CLR', label: 'CLR', x: 260, y: H - 32, w: 40, h: 26 },
    { id: 'FOLLOW', label: 'PLN', x: 306, y: H - 32, w: 42, h: 26 },
    { id: 'ZOUT', label: '-', x: 354, y: H - 32, w: 30, h: 26 },
    { id: 'ZIN', label: '+', x: 388, y: H - 32, w: 30, h: 26 },
    { id: 'BIGMAP', label: 'MAP[M]', x: 424, y: H - 32, w: 80, h: 26 },
  ];

  function drawSoftkeys(navTelemetry) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, H - 38, W, 38);
    ctx.strokeStyle = 'rgba(148, 179, 214, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, H - 38);
    ctx.lineTo(W, H - 38);
    ctx.stroke();

    const activeId = navTelemetry?.activeWaypoint?.airport?.id || null;
    const isMulti = navTelemetry?.routeMode === 'multi';

    for (const btn of buttons) {
      let label = btn.label;
      let active = false;
      if (btn.id === 'MODE') {
        label = isMulti ? 'LEG+' : 'DIR';
        active = isMulti;
      } else if (btn.id === 'FOLLOW') {
        label = followPlane ? 'PLN' : 'WLD';
        active = followPlane;
      } else if (btn.id === activeId) {
        active = true;
      }

      const hovered = hoverButtonId === btn.id;
      ctx.fillStyle = active
        ? 'rgba(14, 165, 233, 0.36)'
        : hovered
          ? 'rgba(51, 65, 85, 0.9)'
          : 'rgba(30, 41, 59, 0.85)';
      ctx.strokeStyle = active
        ? '#38bdf8'
        : hovered
          ? '#94a3b8'
          : 'rgba(148, 179, 214, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = active ? '#7dd3fc' : btn.id === 'BIGMAP' ? '#38bdf8' : '#e2e8f0';
      ctx.font = '700 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 0.5);
    }
  }

  function render(state, navTelemetry, remotePlanes = []) {
    ctx.fillStyle = '#09111e';
    ctx.fillRect(0, 0, W, H);

    const mpp = zoomLevels[zoomIdx];
    const centerX = followPlane ? state.position.x : WORLD_CENTER_X;
    const centerZ = followPlane ? state.position.z : WORLD_CENTER_Z;

    lastProjector = renderNavMap(ctx, mapRect, state, navTelemetry, {
      centerWorldX: centerX,
      centerWorldZ: centerZ,
      metersPerPixel: mpp,
      rotationRad: 0,
      showGrid: true,
      showRunwayDetails: true,
      compact: true,
      aircraftSize: 9,
      remotePlanes,
    });

    // Top bar
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, 34);
    ctx.strokeStyle = 'rgba(148, 179, 214, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.lineTo(W, 34);
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.font = '700 11px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('MFD NAV', 10, 17);

    if (navTelemetry?.hasRoute) {
      const wp = navTelemetry.activeWaypoint;
      const rwyTxt = navTelemetry.recommendedRunway ? ` RWY ${navTelemetry.recommendedRunway}` : '';
      const brgTxt = `${String(navTelemetry.bearingDeg).padStart(3, '0')}°`;
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(
        `→ ${wp.label} · ${navTelemetry.legDistanceNm.toFixed(1)} NM · ${brgTxt}${rwyTxt}`,
        W * 0.52,
        17
      );
      ctx.textAlign = 'right';
      ctx.fillStyle = '#f59e0b';
      const legInfo =
        navTelemetry.waypoints.length > 1
          ? `LEG ${navTelemetry.activeIndex + 1}/${navTelemetry.waypoints.length}`
          : 'DIRECT';
      ctx.fillText(legInfo, W - 10, 17);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'center';
      ctx.fillText('TAP AIRPORT OR [M] TO SET ROUTE', W * 0.56, 17);
    }

    drawSoftkeys(navTelemetry);
    texture.needsUpdate = true;
  }

  function handlePointer(uv, nav, onOpenBigMap, isClick) {
    if (!uv) {
      hoverButtonId = null;
      return false;
    }
    const sx = uv.x * W;
    const sy = (1 - uv.y) * H;

    for (const btn of buttons) {
      if (sx >= btn.x && sx <= btn.x + btn.w && sy >= btn.y && sy <= btn.y + btn.h) {
        hoverButtonId = btn.id;
        if (!isClick) return true;
        if (btn.id === 'KSKY' || btn.id === 'KVTX' || btn.id === 'KCRN' || btn.id === 'KAZR') {
          nav.handleMapSelection({ kind: 'airport', airport: { id: btn.id } });
        } else if (btn.id === 'MODE') {
          nav.toggleRouteMode();
        } else if (btn.id === 'CLR') {
          nav.clearRoute();
        } else if (btn.id === 'FOLLOW') {
          followPlane = !followPlane;
        } else if (btn.id === 'ZIN') {
          zoomIdx = Math.min(zoomLevels.length - 1, zoomIdx + 1);
        } else if (btn.id === 'ZOUT') {
          zoomIdx = Math.max(0, zoomIdx - 1);
        } else if (btn.id === 'BIGMAP') {
          onOpenBigMap?.();
        }
        return true;
      }
    }
    hoverButtonId = null;

    if (
      isClick &&
      lastProjector &&
      sx >= mapRect.x &&
      sx <= mapRect.x + mapRect.w &&
      sy >= mapRect.y &&
      sy <= mapRect.y + mapRect.h
    ) {
      const target = hitTestMapTarget(sx, sy, lastProjector, 26);
      nav.handleMapSelection(target);
      return true;
    }

    return false;
  }

  return {
    texture,
    render,
    handleClick: (uv, nav, onOpenBigMap) => handlePointer(uv, nav, onOpenBigMap, true),
    handleHover: (uv) => handlePointer(uv, null, null, false),
  };
}

/**
 * Authentic Tesla Center Touchscreen split-screen layout for the Roadster:
 * Left card: Drive/Flight gear bar + Speed + Compact Horizon + ALT/V/S + EV/VTOL chips.
 * Right card: Interactive Tesla Navigation Map with visible runway orientations & route dock.
 */
export function createTeslaCockpitDisplay() {
  const TW = 768;
  const TH = 420;
  const canvas = document.createElement('canvas');
  canvas.width = TW;
  canvas.height = TH;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const zoomLevels = [85, 36, 16];
  let zoomIdx = 1;
  let followPlane = true;
  let lastProjector = null;
  let hoverButtonId = null;

  const leftRect = { x: 10, y: 42, w: 268, h: TH - 52 };
  const mapRect = { x: 288, y: 42, w: TW - 298, h: TH - 52 };

  // Floating dock pills at bottom of Tesla Map
  const dockY = mapRect.y + mapRect.h - 36;
  const buttons = [
    { id: 'KSKY', label: 'KSKY', x: mapRect.x + 8, y: dockY, w: 46, h: 28 },
    { id: 'KVTX', label: 'KVTX', x: mapRect.x + 58, y: dockY, w: 46, h: 28 },
    { id: 'KCRN', label: 'KCRN', x: mapRect.x + 108, y: dockY, w: 46, h: 28 },
    { id: 'KAZR', label: 'KAZR', x: mapRect.x + 158, y: dockY, w: 46, h: 28 },
    { id: 'MODE', label: 'DIR', x: mapRect.x + 210, y: dockY, w: 46, h: 28 },
    { id: 'CLR', label: 'CLR', x: mapRect.x + 260, y: dockY, w: 40, h: 28 },
    { id: 'FOLLOW', label: 'PLN', x: mapRect.x + 304, y: dockY, w: 42, h: 28 },
    { id: 'ZOUT', label: '-', x: mapRect.x + 350, y: dockY, w: 26, h: 28 },
    { id: 'ZIN', label: '+', x: mapRect.x + 380, y: dockY, w: 26, h: 28 },
    { id: 'BIGMAP', label: 'MAP', x: mapRect.x + 410, y: dockY, w: 50, h: 28 },
  ];

  function drawCompactHorizon(state, cx, cy, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((state.rollDeg * Math.PI) / 180);
    const maxPitch = state.maxHudPitchDeg || 80;
    const pxPerDeg = 1.65;
    const pitchShift = Math.max(-maxPitch * pxPerDeg, Math.min(maxPitch * pxPerDeg, state.pitchDeg * pxPerDeg));
    ctx.translate(0, pitchShift);

    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(-160, -220, 320, 220);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-160, 0, 320, 220);

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-120, 0);
    ctx.lineTo(120, 0);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.7)';
    ctx.lineWidth = 1.1;
    for (let deg = -30; deg <= 30; deg += 10) {
      if (deg === 0) continue;
      const y = -deg * pxPerDeg;
      ctx.beginPath();
      ctx.moveTo(-16, y);
      ctx.lineTo(16, y);
      ctx.stroke();
    }
    ctx.restore();

    // Boresight + Yoke dot
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy);
    ctx.lineTo(cx - 6, cy);
    ctx.moveTo(cx + 6, cy);
    ctx.lineTo(cx + 18, cy);
    ctx.stroke();

    const yx = cx + state.rollInput * (r * 0.65);
    const yy = cy + state.pitchInput * (r * 0.65);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(yx, yy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    ctx.strokeStyle = 'rgba(148, 179, 214, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  function render(state, navTelemetry, remotePlanes = []) {
    // Sleek Tesla dark UI background
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, TW, TH);

    // 1. Top Tesla Status Bar
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, TW, 34);
    ctx.textBaseline = 'middle';

    // Drive / Flight selector strip (P | D | FLT | HVR)
    const activeMode = !state.engineOn
      ? 'P'
      : state.onGround
        ? 'D'
        : state.airspeedKnots < 45
          ? 'HVR'
          : 'FLT';
    const modes = ['P', 'D', 'FLT', 'HVR'];
    let mx = 16;
    ctx.font = '700 13px "Segoe UI", Consolas, sans-serif';
    ctx.textAlign = 'center';
    for (const m of modes) {
      const isAct = m === activeMode;
      if (isAct) {
        ctx.fillStyle = m === 'P' ? '#334155' : '#0284c7';
        ctx.beginPath();
        ctx.roundRect(mx - 14, 6, 32, 22, 5);
        ctx.fill();
      }
      ctx.fillStyle = isAct ? '#ffffff' : '#64748b';
      ctx.fillText(m, mx + 2, 17);
      mx += 36;
    }

    // Center route / status pill
    ctx.font = '700 12px Consolas, monospace';
    ctx.textAlign = 'center';
    if (navTelemetry?.hasRoute) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(
        `NAV → ${navTelemetry.activeWaypoint.label} · ${navTelemetry.legDistanceNm.toFixed(1)} NM · ${String(navTelemetry.bearingDeg).padStart(3, '0')}°`,
        TW * 0.54,
        17
      );
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('ROADSTER FLIGHT OS · SELECT DESTINATION', TW * 0.54, 17);
    }

    // Right heading + engine dot
    ctx.textAlign = 'right';
    ctx.fillStyle = state.engineOn ? '#22c55e' : '#ef4444';
    ctx.beginPath();
    ctx.arc(TW - 92, 17, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 13px Consolas, monospace';
    ctx.fillText(`HDG ${String(state.headingDeg).padStart(3, '0')}°`, TW - 14, 17);

    // 2. Left Card: Vehicle & Flight Telemetry (Tesla Status Card)
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = 'rgba(148, 179, 214, 0.2)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(leftRect.x, leftRect.y, leftRect.w, leftRect.h, 12);
    ctx.fill();
    ctx.stroke();

    // Speed readout (Tesla huge top-left speedometer)
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 50px "Segoe UI", Consolas, sans-serif';
    ctx.fillText(String(state.airspeedKnots), leftRect.x + 18, leftRect.y + 42);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 12px Consolas, monospace';
    ctx.fillText('KTS', leftRect.x + 18, leftRect.y + 74);

    // Throttle / Power Meter bar on right of speed
    const thrPct = Math.round(state.throttle * 100);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText(`PWR ${thrPct}%`, leftRect.x + leftRect.w - 18, leftRect.y + 28);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.beginPath();
    ctx.roundRect(leftRect.x + leftRect.w - 102, leftRect.y + 40, 84, 8, 4);
    ctx.fill();
    ctx.fillStyle = state.vtolInput > 0 ? '#38bdf8' : '#22c55e';
    ctx.beginPath();
    ctx.roundRect(leftRect.x + leftRect.w - 102, leftRect.y + 40, Math.max(4, 84 * state.throttle), 8, 4);
    ctx.fill();

    // Pitch / Bank text under PWR
    const pRound = Math.round(state.pitchDeg);
    const bRound = Math.round(-state.rollDeg);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`P${pRound >= 0 ? '+' : ''}${pRound}° B${Math.abs(bRound)}°`, leftRect.x + leftRect.w - 18, leftRect.y + 66);

    // Compact Autopilot / Attitude Horizon Sphere
    drawCompactHorizon(state, leftRect.x + leftRect.w * 0.5, leftRect.y + 152, 54);

    // Altitude & V/S split tiles
    const tileY = leftRect.y + 224;
    const tileW = 116;
    for (let i = 0; i < 2; i += 1) {
      const tx = leftRect.x + 14 + i * (tileW + 12);
      ctx.fillStyle = '#0b101b';
      ctx.strokeStyle = 'rgba(148, 179, 214, 0.16)';
      ctx.beginPath();
      ctx.roundRect(tx, tileY, tileW, 64, 8);
      ctx.fill();
      ctx.stroke();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '700 10px Consolas, monospace';
    ctx.fillText('ALTITUDE', leftRect.x + 24, tileY + 16);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 22px Consolas, monospace';
    ctx.fillText(`${state.altitudeFeet}`, leftRect.x + 24, tileY + 42);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 10px Consolas, monospace';
    ctx.fillText('FT', leftRect.x + 98, tileY + 44);

    const vsX = leftRect.x + 14 + tileW + 22;
    ctx.fillStyle = '#64748b';
    ctx.fillText('VERT SPD', vsX, tileY + 16);
    const vsSign = state.verticalSpeedFpm > 0 ? '+' : '';
    ctx.fillStyle = state.verticalSpeedFpm < -800 ? '#f59e0b' : '#f8fafc';
    ctx.font = '700 20px Consolas, monospace';
    ctx.fillText(`${vsSign}${state.verticalSpeedFpm}`, vsX, tileY + 42);

    // Bottom 4 Tesla quick-status chips
    const chipY = leftRect.y + 302;
    const chipW = 56;
    const chips = [
      { lbl: 'ENG', val: state.engineOn ? 'ON' : 'OFF', on: state.engineOn },
      { lbl: 'AERO', val: `${state.targetFlapAngle}°`, on: state.targetFlapAngle > 0 },
      { lbl: 'WHLS', val: state.gearDown ? 'DN' : 'UP', on: state.gearDown },
      { lbl: 'VTOL', val: state.vtolInput > 0 ? 'ASC' : state.vtolInput < 0 ? 'DSC' : 'AUTO', on: state.vtolInput !== 0 },
    ];
    chips.forEach((ch, idx) => {
      const cx = leftRect.x + 14 + idx * (chipW + 5);
      ctx.fillStyle = ch.on ? 'rgba(14, 165, 233, 0.2)' : '#0b101b';
      ctx.strokeStyle = ch.on ? '#38bdf8' : 'rgba(148, 179, 214, 0.16)';
      ctx.beginPath();
      ctx.roundRect(cx, chipY, chipW, 48, 8);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748b';
      ctx.font = '700 9px Consolas, monospace';
      ctx.fillText(ch.lbl, cx + chipW * 0.5, chipY + 15);
      ctx.fillStyle = ch.on ? '#7dd3fc' : '#cbd5e1';
      ctx.font = '700 12px Consolas, monospace';
      ctx.fillText(ch.val, cx + chipW * 0.5, chipY + 34);
    });

    // 3. Right Card: Tesla Navigation Map
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mapRect.x, mapRect.y, mapRect.w, mapRect.h, 12);
    ctx.clip();

    const mpp = zoomLevels[zoomIdx];
    const centerX = followPlane ? state.position.x : WORLD_CENTER_X;
    const centerZ = followPlane ? state.position.z : WORLD_CENTER_Z;

    lastProjector = renderNavMap(ctx, mapRect, state, navTelemetry, {
      centerWorldX: centerX,
      centerWorldZ: centerZ,
      metersPerPixel: mpp,
      rotationRad: 0,
      showGrid: true,
      showRunwayDetails: true,
      compact: true,
      aircraftSize: 10,
      remotePlanes,
    });

    // Floating Tesla Turn/Nav Card (top-left of map)
    if (navTelemetry?.hasRoute) {
      const wp = navTelemetry.activeWaypoint;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(mapRect.x + 10, mapRect.y + 10, 238, 48, 9);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 13px Consolas, monospace';
      const rwyTxt = navTelemetry.recommendedRunway ? ` · RWY ${navTelemetry.recommendedRunway}` : '';
      ctx.fillText(`${wp.label}${rwyTxt}`, mapRect.x + 20, mapRect.y + 25);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 11px Consolas, monospace';
      const eteTxt = navTelemetry.eteMinutes ? ` · ${Math.ceil(navTelemetry.eteMinutes)}m` : '';
      ctx.fillText(
        `${navTelemetry.legDistanceNm.toFixed(1)} NM · BRG ${String(navTelemetry.bearingDeg).padStart(3, '0')}°${eteTxt}`,
        mapRect.x + 20,
        mapRect.y + 44
      );
    }

    // Floating Tesla Bottom Map Dock
    ctx.fillStyle = 'rgba(11, 16, 26, 0.86)';
    ctx.beginPath();
    ctx.roundRect(mapRect.x + 6, dockY - 4, mapRect.w - 12, 36, 9);
    ctx.fill();

    const activeId = navTelemetry?.activeWaypoint?.airport?.id || null;
    const isMulti = navTelemetry?.routeMode === 'multi';
    for (const btn of buttons) {
      let label = btn.label;
      let active = false;
      if (btn.id === 'MODE') {
        label = isMulti ? 'LEG+' : 'DIR';
        active = isMulti;
      } else if (btn.id === 'FOLLOW') {
        label = followPlane ? 'PLN' : 'WLD';
        active = followPlane;
      } else if (btn.id === activeId) {
        active = true;
      }

      const hovered = hoverButtonId === btn.id;
      ctx.fillStyle = active
        ? 'rgba(14, 165, 233, 0.42)'
        : hovered
          ? 'rgba(51, 65, 85, 0.92)'
          : 'rgba(30, 41, 59, 0.88)';
      ctx.strokeStyle = active ? '#38bdf8' : hovered ? '#cbd5e1' : 'rgba(148, 179, 214, 0.25)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = active ? '#e0f2fe' : btn.id === 'BIGMAP' ? '#38bdf8' : '#f1f5f9';
      ctx.font = '700 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 0.5);
    }

    ctx.restore();

    // Map border
    ctx.strokeStyle = 'rgba(148, 179, 214, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(mapRect.x, mapRect.y, mapRect.w, mapRect.h, 12);
    ctx.stroke();

    texture.needsUpdate = true;
  }

  function handlePointer(uv, nav, onOpenBigMap, isClick) {
    if (!uv) {
      hoverButtonId = null;
      return false;
    }
    const sx = uv.x * TW;
    const sy = (1 - uv.y) * TH;

    for (const btn of buttons) {
      if (sx >= btn.x && sx <= btn.x + btn.w && sy >= btn.y && sy <= btn.y + btn.h) {
        hoverButtonId = btn.id;
        if (!isClick) return true;
        if (btn.id === 'KSKY' || btn.id === 'KVTX' || btn.id === 'KCRN' || btn.id === 'KAZR') {
          nav.handleMapSelection({ kind: 'airport', airport: { id: btn.id } });
        } else if (btn.id === 'MODE') {
          nav.toggleRouteMode();
        } else if (btn.id === 'CLR') {
          nav.clearRoute();
        } else if (btn.id === 'FOLLOW') {
          followPlane = !followPlane;
        } else if (btn.id === 'ZIN') {
          zoomIdx = Math.min(zoomLevels.length - 1, zoomIdx + 1);
        } else if (btn.id === 'ZOUT') {
          zoomIdx = Math.max(0, zoomIdx - 1);
        } else if (btn.id === 'BIGMAP') {
          onOpenBigMap?.();
        }
        return true;
      }
    }
    hoverButtonId = null;

    if (
      isClick &&
      lastProjector &&
      sx >= mapRect.x &&
      sx <= mapRect.x + mapRect.w &&
      sy >= mapRect.y &&
      sy <= mapRect.y + mapRect.h - 40
    ) {
      const target = hitTestMapTarget(sx, sy, lastProjector, 26);
      nav.handleMapSelection(target);
      return true;
    }
    return false;
  }

  return {
    texture,
    render,
    handleClick: (uv, nav, onOpenBigMap) => handlePointer(uv, nav, onOpenBigMap, true),
    handleHover: (uv) => handlePointer(uv, null, null, false),
  };
}

/**
 * Transparent green fighter-jet glass HUD combiner display (sits atop the glare shield).
 */
export function createJetHudDisplay() {
  const HW = 384;
  const HH = 336;
  const HCX = HW * 0.5;
  const HCY = HH * 0.5 + 8;
  const HUD_PX_PER_DEG = 2.8;

  const canvas = document.createElement('canvas');
  canvas.width = HW;
  canvas.height = HH;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  function render(state, navTelemetry) {
    ctx.clearRect(0, 0, HW, HH);

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(6, 36, 26, 0.42)';
    ctx.fillRect(0, 0, HW, HH);
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, HW - 4, HH - 4);

    const hudGreen = '#4ade80';
    const hudBright = '#dcfce7';
    ctx.shadowColor = 'rgba(0, 18, 10, 0.85)';
    ctx.shadowBlur = 3;
    ctx.strokeStyle = hudGreen;
    ctx.fillStyle = hudGreen;

    ctx.lineWidth = 1.8;
    ctx.strokeRect(HCX - 38, 12, 76, 26);
    ctx.font = '700 15px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = hudBright;
    ctx.fillText(`${String(state.headingDeg).padStart(3, '0')}°`, HCX, 25);

    ctx.save();
    ctx.beginPath();
    ctx.rect(74, 46, HW - 148, HH - 90);
    ctx.clip();

    ctx.save();
    ctx.translate(HCX, HCY);
    ctx.rotate((state.rollDeg * Math.PI) / 180);
    const maxPitch = state.maxHudPitchDeg || 80;
    const maxShift = maxPitch * HUD_PX_PER_DEG + 20;
    const pitchShift = Math.max(-maxShift, Math.min(maxShift, state.pitchDeg * HUD_PX_PER_DEG));
    ctx.translate(0, pitchShift);

    ctx.strokeStyle = hudGreen;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-110, 0);
    ctx.lineTo(-22, 0);
    ctx.moveTo(22, 0);
    ctx.lineTo(110, 0);
    ctx.stroke();

    ctx.font = '700 11px Consolas, monospace';
    ctx.fillStyle = hudGreen;
    for (let deg = -maxPitch; deg <= maxPitch; deg += 5) {
      if (deg === 0) continue;
      const y = -deg * HUD_PX_PER_DEG;
      const isMajor = deg % 10 === 0;
      const innerGap = isMajor ? 22 : 16;
      const outer = isMajor ? 48 : 28;

      ctx.lineWidth = isMajor ? 1.8 : 1.1;
      if (deg < 0) ctx.setLineDash([4, 3]);
      else ctx.setLineDash([]);

      ctx.beginPath();
      ctx.moveTo(-outer, y);
      ctx.lineTo(-innerGap, y);
      ctx.moveTo(innerGap, y);
      ctx.lineTo(outer, y);
      ctx.stroke();

      if (isMajor) {
        ctx.setLineDash([]);
        const lbl = deg > 0 ? `+${deg}` : String(deg);
        ctx.textAlign = 'right';
        ctx.fillText(lbl, -outer - 4, y);
        ctx.textAlign = 'left';
        ctx.fillText(lbl, outer + 4, y);
      }
    }
    ctx.setLineDash([]);
    ctx.restore();

    ctx.strokeStyle = hudBright;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(HCX - 18, HCY);
    ctx.lineTo(HCX - 9, HCY);
    ctx.lineTo(HCX - 4, HCY + 6);
    ctx.lineTo(HCX, HCY);
    ctx.lineTo(HCX + 4, HCY + 6);
    ctx.lineTo(HCX + 9, HCY);
    ctx.lineTo(HCX + 18, HCY);
    ctx.stroke();

    const fpmX = Math.max(-70, Math.min(70, (state.sideslipDeg || 0) * HUD_PX_PER_DEG));
    const fpmY = Math.max(-70, Math.min(70, (state.aoaDeg || 0) * HUD_PX_PER_DEG));
    ctx.strokeStyle = hudGreen;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(HCX + fpmX, HCY + fpmY, 7, 0, Math.PI * 2);
    ctx.moveTo(HCX + fpmX - 14, HCY + fpmY);
    ctx.lineTo(HCX + fpmX - 7, HCY + fpmY);
    ctx.moveTo(HCX + fpmX + 7, HCY + fpmY);
    ctx.lineTo(HCX + fpmX + 14, HCY + fpmY);
    ctx.moveTo(HCX + fpmX, HCY + fpmY - 7);
    ctx.lineTo(HCX + fpmX, HCY + fpmY - 12);
    ctx.stroke();

    ctx.restore();

    ctx.strokeStyle = hudGreen;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(10, HCY - 22, 62, 38);
    ctx.textAlign = 'center';
    ctx.fillStyle = hudBright;
    ctx.font = '700 18px Consolas, monospace';
    ctx.fillText(String(state.airspeedKnots), 41, HCY - 5);
    ctx.fillStyle = hudGreen;
    ctx.font = '700 9px Consolas, monospace';
    ctx.fillText('KTS', 41, HCY + 10);

    ctx.strokeRect(HW - 74, HCY - 22, 64, 38);
    ctx.fillStyle = hudBright;
    ctx.font = '700 17px Consolas, monospace';
    ctx.fillText(String(state.altitudeFeet), HW - 42, HCY - 5);
    ctx.fillStyle = hudGreen;
    ctx.font = '700 9px Consolas, monospace';
    ctx.fillText('FT', HW - 42, HCY + 10);

    const vsSign = state.verticalSpeedFpm > 0 ? '+' : '';
    ctx.textAlign = 'right';
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText(`${vsSign}${state.verticalSpeedFpm}`, HW - 12, HCY + 32);

    ctx.textAlign = 'left';
    ctx.font = '700 11px Consolas, monospace';
    const gTxt = typeof state.gLoad === 'number' ? state.gLoad.toFixed(1) : '1.0';
    ctx.fillText(`${gTxt}G`, 12, 26);
    ctx.fillText(`THR ${Math.round(state.throttle * 100)}%`, 12, HH - 18);

    if (navTelemetry?.hasRoute) {
      ctx.textAlign = 'center';
      ctx.fillStyle = hudBright;
      ctx.fillText(
        `NAV ${navTelemetry.activeWaypoint.label} ${navTelemetry.legDistanceNm.toFixed(1)}NM`,
        HCX,
        HH - 18
      );
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = hudGreen;
    ctx.fillText(`FLP ${state.targetFlapAngle}°`, HW - 12, 26);
    ctx.fillText(state.gearDown ? 'GEAR DN' : 'GEAR UP', HW - 12, HH - 18);

    texture.needsUpdate = true;
  }

  return { texture, render };
}
