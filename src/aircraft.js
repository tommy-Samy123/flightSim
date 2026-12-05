import * as THREE from 'three';
import { createCockpitPfdDisplay } from './pfdCanvas.js';

export const AIRCRAFT_GEAR_HEIGHT = 1.28; // Distance from fuselage origin to wheel bottom when gear is down

function createWingMaterials() {
  return {
    bodyWhite: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      flatShading: true,
      roughness: 0.45,
      metalness: 0.1,
    }),
    stripeBlue: new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      flatShading: true,
      roughness: 0.4,
      metalness: 0.15,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      flatShading: true,
      roughness: 0.5,
      metalness: 0.55,
    }),
  };
}

function buildWingAssembly(side, mats, { includeNavLight = true } = {}) {
  const wingGroup = new THREE.Group();

  const panel = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.16, 1.45), mats.bodyWhite);
  panel.position.set(side * 0.025, 0, 0);
  panel.castShadow = true;
  panel.receiveShadow = true;
  wingGroup.add(panel);

  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 1.32), mats.stripeBlue);
  tip.position.set(side * 2.45, 0.02, 0.05);
  tip.castShadow = true;
  wingGroup.add(tip);

  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.25), mats.darkMetal);
  strut.position.set(side * -1.0, -0.54, 0);
  strut.rotation.y = Math.PI / 2;
  strut.rotation.x = side * 0.55;
  wingGroup.add(strut);

  if (includeNavLight) {
    const navMat = new THREE.MeshStandardMaterial({
      color: side === -1 ? 0xef4444 : 0x22c55e,
      emissive: side === -1 ? 0xef4444 : 0x22c55e,
      emissiveIntensity: 1.5,
    });
    const navLight = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), navMat);
    navLight.position.set(side * 2.68, 0.04, -0.1);
    wingGroup.add(navLight);
  }

  const flapPivot = new THREE.Group();
  flapPivot.position.set(side * -0.95, -0.04, 0.71);
  const flapMesh = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.09, 0.42), mats.stripeBlue);
  flapMesh.position.z = 0.21;
  flapMesh.castShadow = true;
  flapPivot.add(flapMesh);
  wingGroup.add(flapPivot);

  const aileronPivot = new THREE.Group();
  aileronPivot.position.set(side * 1.25, -0.03, 0.71);
  const aileronMesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.36), mats.bodyWhite);
  aileronMesh.position.z = 0.18;
  aileronPivot.add(aileronMesh);
  wingGroup.add(aileronPivot);

  return { wingGroup, flapPivot, aileronPivot };
}

export function createDetachedWingMesh(side) {
  const mats = createWingMaterials();
  const { wingGroup } = buildWingAssembly(side, mats, { includeNavLight: false });
  return wingGroup;
}

function buildHorizontalTailAssembly(side, mats) {
  const hGroup = new THREE.Group();
  const stab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.11, 0.85), mats.bodyWhite);
  stab.castShadow = true;
  hGroup.add(stab);

  const elevPivot = new THREE.Group();
  elevPivot.position.set(0, 0, 0.41);
  const elevMesh = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.36), mats.stripeBlue);
  elevMesh.position.z = 0.18;
  elevPivot.add(elevMesh);
  hGroup.add(elevPivot);

  return { hGroup, elevPivot };
}

function buildVerticalTailAssembly(mats, { includeBeacon = true } = {}) {
  const vGroup = new THREE.Group();
  const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.48, 1.05), mats.bodyWhite);
  vStab.castShadow = true;
  vGroup.add(vStab);

  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, 0, 0.52);
  const rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.42, 0.44), mats.stripeBlue);
  rudderMesh.position.z = 0.22;
  rudderPivot.add(rudderMesh);
  vGroup.add(rudderPivot);

  let beaconMat = null;
  if (includeBeacon) {
    beaconMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.2,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), beaconMat);
    beacon.position.set(0, 0.78, 0.37);
    vGroup.add(beacon);
  }

  return { vGroup, rudderPivot, beaconMat };
}

export function createDetachedTailMesh(part) {
  const mats = createWingMaterials();
  if (part === 'leftHStab') return buildHorizontalTailAssembly(-1, mats).hGroup;
  if (part === 'rightHStab') return buildHorizontalTailAssembly(1, mats).hGroup;
  return buildVerticalTailAssembly(mats, { includeBeacon: false }).vGroup;
}

export function createAircraft() {
  const root = new THREE.Group();

  const sharedMats = createWingMaterials();
  const bodyWhite = sharedMats.bodyWhite;
  const interiorTrim = new THREE.MeshStandardMaterial({
    color: 0x334155,
    flatShading: true,
    roughness: 0.78,
    metalness: 0.1,
  });
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    flatShading: true,
    roughness: 0.82,
    metalness: 0.15,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    flatShading: true,
    roughness: 0.85,
  });
  const stripeBlue = sharedMats.stripeBlue;
  const stripeAmber = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    flatShading: true,
    roughness: 0.4,
  });
  const darkMetal = sharedMats.darkMetal;
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    flatShading: true,
    roughness: 0.9,
  });
  // Neutral, clearer, less-blue aviation glass that works well from inside and outside
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe6f0f7,
    roughness: 0.08,
    metalness: 0.12,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // --- Fuselage & Hollow Cabin Shell ---
  // Cabin floor & belly tub
  const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.24, 3.1), bodyWhite);
  cabinFloor.position.set(0, -0.46, 0.15);
  cabinFloor.castShadow = true;
  cabinFloor.receiveShadow = true;
  root.add(cabinFloor);

  // Lower cabin side walls (leaves generous tall window openings above y = 0.14)
  for (const side of [-1, 1]) {
    const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 3.1), bodyWhite);
    lowerWall.position.set(side * 0.66, -0.1, 0.15);
    lowerWall.castShadow = true;
    lowerWall.receiveShadow = true;
    root.add(lowerWall);

    // Interior door trim
    const doorTrim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 2.7), interiorTrim);
    doorTrim.position.set(side * 0.6, -0.1, 0.15);
    root.add(doorTrim);

    // Livery accent stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 4.9), stripeBlue);
    stripe.position.set(side * 0.72, -0.12, 0.7);
    root.add(stripe);

    // Slender A-pillars (front windshield frame, taller brow)
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.96, 0.075), bodyWhite);
    aPillar.position.set(side * 0.63, 0.56, -1.04);
    aPillar.rotation.x = 0.72;
    aPillar.rotation.z = side * 0.05;
    aPillar.castShadow = true;
    root.add(aPillar);

    // Slender B-pillars (behind front seats)
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.76, 0.09), bodyWhite);
    bPillar.position.set(side * 0.65, 0.5, 0.35);
    bPillar.castShadow = true;
    root.add(bPillar);

    // Rear cabin side panels
    const rearSide = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.76, 0.92), bodyWhite);
    rearSide.position.set(side * 0.66, 0.5, 1.24);
    rearSide.castShadow = true;
    root.add(rearSide);
  }

  // Rear cabin bulkhead & roof cap
  const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.28, 0.14), interiorTrim);
  bulkhead.position.set(0, 0.18, 1.62);
  bulkhead.castShadow = true;
  root.add(bulkhead);

  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 2.42), bodyWhite);
  cabinRoof.position.set(0, 0.88, 0.46);
  cabinRoof.castShadow = true;
  root.add(cabinRoof);

  // Taller, clearer front windshield pane & side window panes
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.96), glassMat);
  windshield.position.set(0, 0.56, -1.04);
  windshield.rotation.x = 0.72;
  root.add(windshield);

  for (const side of [-1, 1]) {
    const frontSideGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.72), glassMat);
    frontSideGlass.position.set(side * 0.67, 0.49, -0.24);
    frontSideGlass.rotation.y = side * (Math.PI / 2);
    root.add(frontSideGlass);

    const midSideGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.7), glassMat);
    midSideGlass.position.set(side * 0.67, 0.49, 0.58);
    midSideGlass.rotation.y = side * (Math.PI / 2);
    root.add(midSideGlass);
  }

  // --- Cockpit Interior (Dashboard, Avionics, Yoke, Seats, Throttle) ---
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.46, 0.42), dashMat);
  dashBase.position.set(0, 0.05, -1.16);
  root.add(dashBase);

  const glareShield = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.055, 0.48), interiorTrim);
  glareShield.position.set(0, 0.29, -1.15);
  root.add(glareShield);

  // Live glass-cockpit PFD (left panel) & MFD (right panel)
  const pfdDisplay = createCockpitPfdDisplay();
  const screenPfdMat = new THREE.MeshBasicMaterial({ map: pfdDisplay.texture });
  const screenMfdMat = new THREE.MeshBasicMaterial({ color: 0x0c4a6e });

  const pfdFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.03), interiorTrim);
  pfdFrame.position.set(-0.26, 0.13, -0.95);
  root.add(pfdFrame);

  const pfdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.37, 0.225), screenPfdMat);
  pfdScreen.position.set(-0.26, 0.13, -0.933);
  root.add(pfdScreen);

  const mfdFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.03), interiorTrim);
  mfdFrame.position.set(0.26, 0.13, -0.95);
  root.add(mfdFrame);

  const mfdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.22), screenMfdMat);
  mfdScreen.position.set(0.26, 0.13, -0.933);
  root.add(mfdScreen);

  // Standby compass perched atop glare shield
  const compass = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.08), dashMat);
  compass.position.set(0, 0.35, -1.04);
  root.add(compass);

  // Center console & moving throttle lever
  const consolePedestal = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.56), interiorTrim);
  consolePedestal.position.set(0, -0.22, -0.92);
  root.add(consolePedestal);

  const throttleShaft = new THREE.Group();
  throttleShaft.position.set(0.03, -0.1, -0.95);
  const leverArm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.16, 0.025), darkMetal);
  leverArm.position.y = 0.08;
  const leverKnob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), dashMat);
  leverKnob.position.y = 0.16;
  throttleShaft.add(leverArm, leverKnob);
  root.add(throttleShaft);

  // Animated Control Yoke (pushes/pulls with pitch, rotates with roll)
  const yokeGroup = new THREE.Group();
  yokeGroup.position.set(0, 0.06, -0.82);

  const yokeCol = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 8), darkMetal);
  yokeCol.rotation.x = Math.PI / 2;
  yokeCol.position.z = -0.14;
  yokeGroup.add(yokeCol);

  const yokeWheel = new THREE.Group();
  const yokeBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.03), dashMat);
  yokeWheel.add(yokeBar);
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.13, 0.036), dashMat);
    grip.position.set(side * 0.13, 0.045, 0);
    yokeWheel.add(grip);
  }
  yokeGroup.add(yokeWheel);
  root.add(yokeGroup);

  // Low-poly Pilot Seats
  for (const side of [-0.32, 0.32]) {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.46), seatMat);
    cushion.position.set(side, -0.3, -0.22);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.1), seatMat);
    backrest.position.set(side, 0.02, 0.02);
    backrest.rotation.x = -0.14;
    root.add(cushion, backrest);
  }

  // Engine Cowling (Nose toward -Z)
  const cowling = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.84, 1.45), bodyWhite);
  cowling.position.set(0, -0.12, -2.05);
  cowling.castShadow = true;
  root.add(cowling);

  const cowlCap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.7, 0.35), stripeBlue);
  cowlCap.position.set(0, -0.12, -2.8);
  root.add(cowlCap);

  // Tapered Tail Boom
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.7, 3.6, 6), bodyWhite);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 0.1, 3.45);
  tailBoom.castShadow = true;
  root.add(tailBoom);

  // --- Propeller ---
  const propellerGroup = new THREE.Group();
  propellerGroup.position.set(0, -0.1, -3.02);

  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 8), darkMetal);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.18;
  propellerGroup.add(spinner);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.95, 0.04), darkMetal);
  blade.castShadow = true;
  propellerGroup.add(blade);

  for (const dir of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.18, 0.045), stripeAmber);
    tip.position.y = dir * 0.9;
    propellerGroup.add(tip);
  }

  const propBlur = new THREE.Mesh(
    new THREE.CircleGeometry(0.98, 18),
    new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  propBlur.position.z = -0.02;
  propellerGroup.add(propBlur);
  root.add(propellerGroup);

  // --- High Main Wing (center section + detachable left/right wing panels) ---
  const wingCenter = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 1.45), bodyWhite);
  wingCenter.position.set(0, 0.88, -0.15);
  wingCenter.castShadow = true;
  wingCenter.receiveShadow = true;
  root.add(wingCenter);

  const leftWingAsm = buildWingAssembly(-1, sharedMats, { includeNavLight: true });
  leftWingAsm.wingGroup.position.set(-3.0, 0.88, -0.15);
  root.add(leftWingAsm.wingGroup);

  const rightWingAsm = buildWingAssembly(1, sharedMats, { includeNavLight: true });
  rightWingAsm.wingGroup.position.set(3.0, 0.88, -0.15);
  root.add(rightWingAsm.wingGroup);

  // Sheared wing stubs shown when a wing is clipped off
  const leftStub = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.72), darkMetal);
  leftStub.position.set(-0.84, 0.88, -0.15);
  leftStub.rotation.z = 0.08;
  leftStub.visible = false;
  root.add(leftStub);

  const rightStub = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.72), darkMetal);
  rightStub.position.set(0.84, 0.88, -0.15);
  rightStub.rotation.z = -0.08;
  rightStub.visible = false;
  root.add(rightStub);

  const leftFlapPivot = leftWingAsm.flapPivot;
  const rightFlapPivot = rightWingAsm.flapPivot;
  const leftAileronPivot = leftWingAsm.aileronPivot;
  const rightAileronPivot = rightWingAsm.aileronPivot;

  // --- Empennage (Detachable Horizontal & Vertical Tail Fins) ---
  const hStabCenter = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.85), bodyWhite);
  hStabCenter.position.set(0, 0.28, 4.95);
  hStabCenter.castShadow = true;
  root.add(hStabCenter);

  const leftHStabAsm = buildHorizontalTailAssembly(-1, sharedMats);
  leftHStabAsm.hGroup.position.set(-0.95, 0.28, 4.95);
  root.add(leftHStabAsm.hGroup);

  const rightHStabAsm = buildHorizontalTailAssembly(1, sharedMats);
  rightHStabAsm.hGroup.position.set(0.95, 0.28, 4.95);
  root.add(rightHStabAsm.hGroup);

  const vTailAsm = buildVerticalTailAssembly(sharedMats, { includeBeacon: true });
  vTailAsm.vGroup.position.set(0, 0.98, 4.88);
  root.add(vTailAsm.vGroup);

  // Sheared tail stubs shown when tail fins clip off
  const leftTailStub = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.48), darkMetal);
  leftTailStub.position.set(-0.27, 0.28, 4.95);
  leftTailStub.visible = false;
  root.add(leftTailStub);

  const rightTailStub = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.48), darkMetal);
  rightTailStub.position.set(0.27, 0.28, 4.95);
  rightTailStub.visible = false;
  root.add(rightTailStub);

  const vTailStub = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.62), darkMetal);
  vTailStub.position.set(0, 0.32, 4.88);
  vTailStub.visible = false;
  root.add(vTailStub);

  const leftElevPivot = leftHStabAsm.elevPivot;
  const rightElevPivot = rightHStabAsm.elevPivot;
  const rudderPivot = vTailAsm.rudderPivot;
  const beaconMat = vTailAsm.beaconMat;

  // --- Retractable Landing Gear ---
  function makeWheelAssembly(radius) {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.18, 12), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.2, 8), bodyWhite);
    hub.rotation.z = Math.PI / 2;
    wheelGroup.add(tire, hub);
    return wheelGroup;
  }

  // Nose gear
  const noseGearPivot = new THREE.Group();
  noseGearPivot.position.set(0, -0.45, -1.95);
  const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.68, 6), darkMetal);
  noseStrut.position.y = -0.34;
  noseGearPivot.add(noseStrut);
  const noseWheel = makeWheelAssembly(0.22);
  noseWheel.position.y = -0.61;
  noseGearPivot.add(noseWheel);
  root.add(noseGearPivot);

  // Main left & right gear
  const mainGearPivots = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.62, -0.42, 0.35);

    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.78, 0.14), darkMetal);
    strut.position.set(side * 0.32, -0.32, 0);
    strut.rotation.z = side * 0.62;
    strut.castShadow = true;
    pivot.add(strut);

    const wheel = makeWheelAssembly(0.27);
    wheel.position.set(side * 0.6, -0.59, 0);
    pivot.add(wheel);

    root.add(pivot);
    mainGearPivots.push({ pivot, side });
  }

  return {
    mesh: root,
    getWingWorldTransform(side, targetPos, targetQuat) {
      const grp = side === -1 ? leftWingAsm.wingGroup : rightWingAsm.wingGroup;
      root.updateMatrixWorld(true);
      grp.getWorldPosition(targetPos);
      grp.getWorldQuaternion(targetQuat);
    },
    getTailWorldTransform(part, targetPos, targetQuat) {
      const grp =
        part === 'leftHStab'
          ? leftHStabAsm.hGroup
          : part === 'rightHStab'
            ? rightHStabAsm.hGroup
            : vTailAsm.vGroup;
      root.updateMatrixWorld(true);
      grp.getWorldPosition(targetPos);
      grp.getWorldQuaternion(targetQuat);
    },
    updateVisuals(state, dt, elapsed) {
      root.visible = !state.crashed;
      leftWingAsm.wingGroup.visible = !state.leftWingClipped;
      rightWingAsm.wingGroup.visible = !state.rightWingClipped;
      leftStub.visible = state.leftWingClipped;
      rightStub.visible = state.rightWingClipped;

      leftHStabAsm.hGroup.visible = !state.leftTailClipped;
      rightHStabAsm.hGroup.visible = !state.rightTailClipped;
      vTailAsm.vGroup.visible = !state.vTailClipped;
      leftTailStub.visible = state.leftTailClipped;
      rightTailStub.visible = state.rightTailClipped;
      vTailStub.visible = state.vTailClipped;

      // Spin propeller proportional to RPM
      const rps = (state.rpm / 60) * 0.55;
      propellerGroup.rotation.z += rps * dt * Math.PI * 2;
      const blurOpacity = Math.min(0.45, Math.max(0, (state.rpm - 550) / 2200));
      propBlur.material.opacity = blurOpacity;

      // Flaps angle (0, 15, 35 deg downward)
      const flapRad = THREE.MathUtils.degToRad(state.flapAngle);
      leftFlapPivot.rotation.x = flapRad;
      rightFlapPivot.rotation.x = flapRad;

      // Control surfaces visual deflection
      leftAileronPivot.rotation.x = state.rollInput * 0.42;
      rightAileronPivot.rotation.x = -state.rollInput * 0.42;
      leftElevPivot.rotation.x = -state.pitchInput * 0.45;
      rightElevPivot.rotation.x = -state.pitchInput * 0.45;
      rudderPivot.rotation.y = -state.rudderInput * 0.48;

      // Cockpit animated yoke & throttle lever
      yokeWheel.rotation.z = -state.rollInput * 0.75;
      yokeGroup.position.z = -0.82 + state.pitchInput * 0.08;
      throttleShaft.rotation.x = -state.throttle * 0.7 + 0.35;

      // Retractable landing gear animation (gearDeploy: 1 = down, 0 = tucked up)
      const retract = 1 - state.gearDeploy;
      noseGearPivot.rotation.x = retract * 1.45;
      noseGearPivot.position.y = -0.45 + retract * 0.25;

      for (const { pivot, side } of mainGearPivots) {
        pivot.rotation.z = -side * retract * 1.38;
        pivot.position.y = -0.42 + retract * 0.22;
      }

      // Beacon strobe pulse
      const strobe = Math.sin(elapsed * 7.5) > 0.85 ? 2.4 : 0.15;
      beaconMat.emissiveIntensity = strobe;

      // Update live cockpit left display panel (PFD)
      pfdDisplay.render(state);
    },
  };
}
