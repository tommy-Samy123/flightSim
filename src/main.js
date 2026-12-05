import * as THREE from 'three';
import { createAircraft } from './aircraft.js';
import { createControls } from './controls.js';
import { createHud } from './hud.js';
import { createFlightPhysics } from './physics.js';
import { createWorld } from './world.js';

const CAMERA_MODES = ['CHASE', 'COCKPIT', 'WIDE'];

function init() {
  const canvas = document.getElementById('sim-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8bc6ec);
  scene.fog = new THREE.FogExp2(0x9bd0ef, 0.00028);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 6500);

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

  // World, Aircraft, Physics
  const world = createWorld(scene);
  const aircraft = createAircraft();
  scene.add(aircraft.mesh);

  const physics = createFlightPhysics();

  let cameraModeIndex = 0;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredCamLook = new THREE.Vector3();
  const sunOffset = new THREE.Vector3(220, 320, 140);

  const hud = createHud({
    onCameraClick: cycleCamera,
    onMouseModeClick: () => controls.togglePointerLock(),
    onInvertYClick: () => {
      const inverted = controls.toggleInvertPitch();
      hud.setInvertYLabel(inverted);
    },
    onResetClick: () => {
      controls.resetStick();
      physics.reset();
      snapCamera();
    },
  });

  const controls = createControls({
    canvas,
    onToggleEngine: () => physics.toggleEngine(),
    onCycleFlaps: () => physics.cycleFlaps(),
    onToggleGear: () => physics.toggleGear(),
    onCycleCamera: cycleCamera,
    onReset: () => {
      physics.reset();
      snapCamera();
    },
    onToggleHelp: () => hud.toggleHelp(),
    onPointerLockChange: (locked) => hud.setMouseModeLabel(locked),
  });

  function cycleCamera() {
    cameraModeIndex = (cameraModeIndex + 1) % CAMERA_MODES.length;
    hud.setCameraLabel(CAMERA_MODES[cameraModeIndex]);
  }

  function computeCameraTargets() {
    const { position, quaternion } = physics.state;
    const mode = CAMERA_MODES[cameraModeIndex];

    if (mode === 'COCKPIT') {
      desiredCamPos.set(0, 0.62, -0.55).applyQuaternion(quaternion).add(position);
      desiredCamLook.set(0, 0.42, -35).applyQuaternion(quaternion).add(position);
    } else if (mode === 'WIDE') {
      desiredCamPos.set(6.5, 4.4, 18.5).applyQuaternion(quaternion).add(position);
      desiredCamLook.set(0, 0.5, -14).applyQuaternion(quaternion).add(position);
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
    physics.step(dt, input);

    const { state } = physics;
    aircraft.mesh.position.copy(state.position);
    aircraft.mesh.quaternion.copy(state.quaternion);
    aircraft.updateVisuals(state, dt, elapsed);

    world.update(dt, elapsed);

    // Keep sunlight shadow box centered near aircraft
    sunLight.position.copy(state.position).add(sunOffset);
    sunLight.target.position.copy(state.position);

    // Smooth camera tracking (tight in cockpit, damped external in chase/wide)
    computeCameraTargets();
    const mode = CAMERA_MODES[cameraModeIndex];
    if (mode === 'COCKPIT') {
      camPos.copy(desiredCamPos);
      camLook.copy(desiredCamLook);
      camera.up.set(0, 1, 0).applyQuaternion(state.quaternion);
    } else {
      const posSmooth = 1 - Math.exp(-8.5 * dt);
      const lookSmooth = 1 - Math.exp(-12 * dt);
      camPos.lerp(desiredCamPos, posSmooth);
      camLook.lerp(desiredCamLook, lookSmooth);
      camera.up.set(0, 1, 0);
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    hud.update(state);
    renderer.render(scene, camera);
  }

  animate();
}

init();
