import * as THREE from 'three';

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
    // Clip central attitude area
    const clipX = 112;
    const clipY = 38;
    const clipW = W - 224;
    const clipH = H - 72;
    ctx.beginPath();
    ctx.rect(clipX, clipY, clipW, clipH);
    ctx.clip();

    // Rotate & shift artificial horizon inside central display
    const maxPitch = state.maxHudPitchDeg || 30;
    const maxShift = maxPitch * PX_PER_DEG + 24;
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate((state.rollDeg * Math.PI) / 180);
    const pitchShift = Math.max(-maxShift, Math.min(maxShift, state.pitchDeg * PX_PER_DEG));
    ctx.translate(0, pitchShift);

    // Sky & Ground (oversized to support up to ±80° jet pitch)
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

    // Horizon line
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-260, 0);
    ctx.lineTo(260, 0);
    ctx.stroke();

    // Pitch ladder (5° increments up to ±maxPitch)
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

    // Fixed bank scale arc (5° to 30° left & right)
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

    // Rotating bank pointer (tilts toward the banked wing)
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

    // Fixed amber aircraft boresight symbol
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

    // Yoke position reticle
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

  function render(state) {
    // Dark avionics background
    ctx.fillStyle = '#09111e';
    ctx.fillRect(0, 0, W, H);

    // Central attitude indicator
    drawHorizon(state);

    // Side tape panels (Left: IAS / THR, Right: ALT / V/S)
    ctx.fillStyle = 'rgba(11, 18, 32, 0.94)';
    ctx.fillRect(0, 38, 112, H - 72);
    ctx.fillRect(W - 112, 38, 112, H - 72);

    ctx.strokeStyle = 'rgba(148, 179, 214, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(112, 38, W - 224, H - 72);

    // Top bar: HDG + RWY DIST + Flight Mode
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, 38);
    ctx.fillStyle = '#8ea4be';
    ctx.font = '700 11px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`RWY ${state.runwayDistanceNm.toFixed(1)} NM`, 12, 19);

    // Heading box centered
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

    // Left panel: IAS + THR + RPM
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

    // Throttle bar
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(14, 190, 82, 8);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(14, 190, 82 * state.throttle, 8);

    ctx.fillStyle = '#8ea4be';
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText(`RPM ${Math.round(state.rpm)}`, 14, 218);

    // Right panel: ALT + V/S + Pitch/Bank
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

    // Bottom status bar: ENG, FLAPS, GEAR, Alerts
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

    // Warning badge on bottom right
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
