export function createHud({
  onCameraClick,
  onResetCamClick,
  onMouseModeClick,
  onInvertYClick,
  onResetClick,
}) {
  const els = {
    engineLed: document.getElementById('engine-led'),
    annFlightMode: document.getElementById('ann-flight-mode'),
    annStall: document.getElementById('ann-stall'),
    annGear: document.getElementById('ann-gear'),
    annBounce: document.getElementById('ann-bounce'),
    annGearLock: document.getElementById('ann-gear-lock'),
    annBrakes: document.getElementById('ann-brakes'),
    valIas: document.getElementById('val-ias'),
    valAlt: document.getElementById('val-alt'),
    valVs: document.getElementById('val-vs'),
    valHdg: document.getElementById('val-hdg'),
    valRwyDist: document.getElementById('val-rwy-dist'),
    valThrottle: document.getElementById('val-throttle'),
    throttleFill: document.getElementById('throttle-fill'),
    valEngine: document.getElementById('val-engine'),
    valFlaps: document.getElementById('val-flaps'),
    valGear: document.getElementById('val-gear'),
    valRpm: document.getElementById('val-rpm'),
    yokeOverlay: document.getElementById('yoke-overlay'),
    yokeDot: document.getElementById('yoke-dot'),
    horizonBall: document.getElementById('horizon-ball'),
    btnCamera: document.getElementById('btn-camera'),
    btnResetCam: document.getElementById('btn-reset-cam'),
    btnMouseMode: document.getElementById('btn-mouse-mode'),
    btnInvertY: document.getElementById('btn-invert-y'),
    btnReset: document.getElementById('btn-reset'),
    btnHelp: document.getElementById('btn-help'),
    btnCloseHelp: document.getElementById('btn-close-help'),
    controlsPanel: document.getElementById('controls-panel'),
  };

  function toggleHelp() {
    els.controlsPanel.classList.toggle('hidden');
  }

  els.btnCamera.addEventListener('click', () => onCameraClick?.());
  els.btnResetCam.addEventListener('click', () => onResetCamClick?.());
  els.btnMouseMode.addEventListener('click', () => onMouseModeClick?.());
  els.btnInvertY.addEventListener('click', () => onInvertYClick?.());
  els.btnReset.addEventListener('click', () => onResetClick?.());
  els.btnHelp.addEventListener('click', toggleHelp);
  els.btnCloseHelp.addEventListener('click', () => els.controlsPanel.classList.add('hidden'));

  return {
    toggleHelp,
    setCameraLabel(label) {
      els.btnCamera.textContent = `CAM: ${label}`;
      els.btnResetCam.classList.toggle('hidden', label !== 'WIDE' && label !== 'COCKPIT');
    },
    setMouseModeLabel(locked) {
      els.btnMouseMode.textContent = locked ? 'MOUSE: LOCKED' : 'MOUSE: FREE';
      els.btnMouseMode.classList.toggle('active', locked);
    },
    setInvertYLabel(inverted) {
      els.btnInvertY.textContent = inverted ? 'PITCH: INV' : 'PITCH: NORM';
      els.btnInvertY.classList.toggle('active', inverted);
    },
    update(state) {
      els.valIas.textContent = String(state.airspeedKnots);
      els.valAlt.textContent = String(state.altitudeFeet);

      const vsSign = state.verticalSpeedFpm > 0 ? '+' : '';
      els.valVs.textContent = `${vsSign}${state.verticalSpeedFpm}`;

      const hdgStr = String(state.headingDeg).padStart(3, '0');
      els.valHdg.textContent = `${hdgStr}°`;
      els.valRwyDist.textContent = `RWY ${state.runwayDistanceNm.toFixed(1)} NM`;

      const thrPct = Math.round(state.throttle * 100);
      els.valThrottle.textContent = `${thrPct}%`;
      els.throttleFill.style.width = `${thrPct}%`;
      els.valRpm.textContent = String(Math.round(state.rpm));

      // Engine state
      els.engineLed.classList.toggle('running', state.engineOn);
      els.valEngine.textContent = state.engineOn ? 'ON' : 'OFF';
      els.valEngine.className = `sys-state ${state.engineOn ? 'active' : 'off'}`;

      // Flaps state
      const flapStep = state.targetFlapAngle;
      els.valFlaps.textContent = flapStep === 0 ? 'UP 0°' : flapStep === 15 ? 'T/O 15°' : 'LDG 35°';
      els.valFlaps.className = `sys-state ${flapStep > 0 ? 'warn' : ''}`;

      // Gear state
      const inTransit = Math.abs(state.gearDeploy - (state.gearDown ? 1 : 0)) > 0.03;
      if (inTransit) {
        els.valGear.textContent = 'TRANSIT';
        els.valGear.className = 'sys-state warn';
      } else if (state.gearDown) {
        els.valGear.textContent = 'DOWN';
        els.valGear.className = 'sys-state active';
      } else {
        els.valGear.textContent = 'UP';
        els.valGear.className = 'sys-state off';
      }

      // Annunciators
      if (state.invertedOnGround) {
        els.annFlightMode.textContent = 'INVERTED';
        els.annFlightMode.classList.remove('airborne');
      } else if (state.onGround) {
        els.annFlightMode.textContent = state.onPaved ? 'ON RUNWAY' : 'ON TERRAIN';
        els.annFlightMode.classList.remove('airborne');
      } else {
        els.annFlightMode.textContent = `AIRBORNE · ${state.aglFeet} FT AGL`;
        els.annFlightMode.classList.add('airborne');
      }

      els.annStall.classList.toggle('hidden', !state.stalling);
      const gearWarning = !state.gearDown && !state.onGround && state.aglFeet < 180;
      els.annGear.classList.toggle('hidden', !gearWarning);
      els.annBounce.classList.toggle('hidden', state.bounceTimer <= 0);
      if (state.bounceTimer > 0) {
        els.annBounce.textContent = `${state.bounceLabel} · -${state.lastBounceFpm} FPM`;
      }
      els.annGearLock.classList.toggle('hidden', state.gearBlockedTimer <= 0);
      els.annBrakes.classList.toggle('hidden', !(state.brakes && state.onGround));

      // Virtual Yoke Dot (max 34px radius inside 84px bottom ring)
      const yokeX = state.rollInput * 34;
      const yokeY = state.pitchInput * 34;
      els.yokeDot.style.transform = `translate(${yokeX.toFixed(1)}px, ${yokeY.toFixed(1)}px)`;

      // Artificial Horizon attitude indicator
      const pitchShift = Math.max(-24, Math.min(24, state.pitchDeg * 0.72));
      els.horizonBall.style.transform = `rotate(${state.rollDeg.toFixed(1)}deg) translateY(${pitchShift.toFixed(1)}px)`;
    },
  };
}
