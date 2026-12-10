export function createControls({
  canvas,
  onToggleEngine,
  onCycleFlaps,
  onToggleGear,
  onCycleCamera,
  onResetWideCamera,
  onToggleMap,
  isMapOpen,
  onReset,
  onToggleHelp,
  onPointerLockChange,
  onMouseControlChange,
}) {
  const keys = new Set();

  let pointerLocked = false;
  let mouseControlEnabled = true;
  let invertPitch = false;

  // Raw target stick coordinates in [-1, 1]
  let targetRoll = 0;
  let targetPitch = 0;

  // Smoothed outputs
  let roll = 0;
  let pitch = 0;
  let rudder = 0;

  function applyDeadzone(value, deadzone = 0.055) {
    const abs = Math.abs(value);
    if (abs <= deadzone) return 0;
    const scaled = (abs - deadzone) / (1 - deadzone);
    return Math.sign(value) * scaled;
  }

  // Non-linear response curve: fine precision near center, full throw at edges
  function applyResponseCurve(value, expo = 0.58) {
    const abs = Math.abs(value);
    const curved = (1 - expo) * abs + expo * abs * abs * 1.15;
    return Math.sign(value) * Math.min(1, curved);
  }

  function handleMouseMove(e) {
    if (!mouseControlEnabled || isMapOpen?.()) return;
    const pitchSign = invertPitch ? -1 : 1;

    if (pointerLocked) {
      const sensitivity = 0.00105;
      targetRoll = Math.max(-1, Math.min(1, targetRoll + e.movementX * sensitivity));
      targetPitch = Math.max(-1, Math.min(1, targetPitch + e.movementY * sensitivity * pitchSign));
      return;
    }

    const halfW = window.innerWidth * 0.5;
    const halfH = window.innerHeight * 0.5;
    const nx = (e.clientX - halfW) / (halfW * 0.85);
    const ny = (e.clientY - halfH) / (halfH * 0.85);

    const clampedX = Math.max(-1, Math.min(1, nx));
    const clampedY = Math.max(-1, Math.min(1, ny));

    targetRoll = applyDeadzone(clampedX);
    targetPitch = applyDeadzone(clampedY) * pitchSign;
  }

  function handleKeyDown(e) {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) {
      return;
    }
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    keys.add(code);

    if (e.repeat) return;

    if (code === 'KeyM') {
      onToggleMap?.();
      return;
    }

    if (isMapOpen?.()) {
      return;
    }

    switch (code) {
      case 'KeyI':
        onToggleEngine?.();
        break;
      case 'KeyF':
        onCycleFlaps?.();
        break;
      case 'KeyG':
        onToggleGear?.();
        break;
      case 'KeyC':
        onCycleCamera?.();
        break;
      case 'Space':
        onResetWideCamera?.();
        break;
      case 'KeyL':
        togglePointerLock();
        break;
      case 'KeyX':
        toggleMouseControl();
        break;
      case 'KeyR':
        resetStick();
        onReset?.();
        break;
      case 'KeyH':
        onToggleHelp?.();
        break;
      default:
        break;
    }
  }

  function handleKeyUp(e) {
    keys.delete(e.code);
  }

  function handleBlur() {
    keys.clear();
  }

  function handlePointerLockEvent() {
    pointerLocked = document.pointerLockElement === canvas;
    if (!pointerLocked) {
      targetRoll = 0;
      targetPitch = 0;
    }
    onPointerLockChange?.(pointerLocked);
  }

  function togglePointerLock() {
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock();
    } else {
      if (!mouseControlEnabled) {
        mouseControlEnabled = true;
        onMouseControlChange?.(true);
      }
      canvas.requestPointerLock?.();
    }
  }

  function toggleMouseControl() {
    mouseControlEnabled = !mouseControlEnabled;
    if (!mouseControlEnabled) {
      targetRoll = 0;
      targetPitch = 0;
      if (document.pointerLockElement === canvas) {
        document.exitPointerLock();
      }
    }
    onMouseControlChange?.(mouseControlEnabled);
    return mouseControlEnabled;
  }

  function resetStick() {
    targetRoll = 0;
    targetPitch = 0;
    roll = 0;
    pitch = 0;
    rudder = 0;
  }

  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleBlur);
  document.addEventListener('pointerlockchange', handlePointerLockEvent);

  return {
    update(dt) {
      // Smooth yoke response with non-linear precision curve near center
      const stickLerp = 1 - Math.exp(-9.0 * dt);
      const curvedRoll = applyResponseCurve(targetRoll);
      const curvedPitch = applyResponseCurve(targetPitch);
      roll += (curvedRoll - roll) * stickLerp;
      pitch += (curvedPitch - pitch) * stickLerp;

      // Rudder: A = left (+1), D = right (-1)
      const left = keys.has('KeyA') ? 1 : 0;
      const right = keys.has('KeyD') ? 1 : 0;
      const targetRudder = left - right;
      const rudderLerp = 1 - Math.exp(-6.5 * dt);
      rudder += (targetRudder - rudder) * rudderLerp;

      return {
        throttleDelta: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
        vtol: (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0),
        rudder,
        pitch,
        roll,
        brakes: keys.has('KeyB'),
        camPanX: (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0),
        camPanY: (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0),
      };
    },
    togglePointerLock,
    toggleMouseControl,
    toggleInvertPitch() {
      invertPitch = !invertPitch;
      return invertPitch;
    },
    isInvertPitch: () => invertPitch,
    isPointerLocked: () => pointerLocked,
    isMouseControlEnabled: () => mouseControlEnabled,
    resetStick,
    dispose() {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('pointerlockchange', handlePointerLockEvent);
    },
  };
}
