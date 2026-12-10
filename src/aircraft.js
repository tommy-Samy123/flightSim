import * as THREE from 'three';
import {
  createCockpitMfdDisplay,
  createCockpitPfdDisplay,
  createJetHudDisplay,
  createTeslaCockpitDisplay,
} from './pfdCanvas.js';

export const AIRCRAFT_GEAR_HEIGHT = 1.28; // Default trainer gear height

function createMaterials(type = 'cessna') {
  const isJet = type === 'jet';
  const isSeaplane = type === 'seaplane';
  const isRoadster = type === 'roadster';

  return {
    bodyPrimary: new THREE.MeshStandardMaterial({
      color: isRoadster ? 0xf8fafc : isJet ? 0x64748b : 0xf8fafc,
      flatShading: true,
      roughness: isRoadster ? 0.22 : isJet ? 0.38 : 0.45,
      metalness: isRoadster ? 0.24 : isJet ? 0.35 : 0.1,
    }),
    accentMain: new THREE.MeshStandardMaterial({
      color: isRoadster ? 0x475569 : isJet ? 0x0ea5e9 : isSeaplane ? 0x0d9488 : 0x0284c7,
      flatShading: true,
      roughness: isRoadster ? 0.38 : 0.4,
      metalness: isRoadster ? 0.32 : 0.18,
    }),
    accentSecondary: new THREE.MeshStandardMaterial({
      color: isJet ? 0xf97316 : isSeaplane ? 0xfacc15 : 0xf59e0b,
      flatShading: true,
      roughness: 0.4,
    }),
    interiorTrim: new THREE.MeshStandardMaterial({
      color: 0x334155,
      flatShading: true,
      roughness: 0.78,
      metalness: 0.1,
    }),
    dashMat: new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      flatShading: true,
      roughness: 0.82,
      metalness: 0.15,
    }),
    seatMat: new THREE.MeshStandardMaterial({
      color: 0x475569,
      flatShading: true,
      roughness: 0.85,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      flatShading: true,
      roughness: 0.5,
      metalness: 0.55,
    }),
    tireMat: new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      flatShading: true,
      roughness: 0.9,
    }),
    glassMat: new THREE.MeshStandardMaterial({
      color: 0xe6f0f7,
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  };
}

function buildHighWingAssembly(side, mats, { spanScale = 1, includeNavLight = true } = {}) {
  const wingGroup = new THREE.Group();
  const panelLen = 4.55 * spanScale;

  const panel = new THREE.Mesh(new THREE.BoxGeometry(panelLen, 0.16, 1.45), mats.bodyPrimary);
  panel.position.set(side * 0.025 * spanScale, 0, 0);
  panel.castShadow = true;
  panel.receiveShadow = true;
  wingGroup.add(panel);

  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 1.32), mats.accentMain);
  tip.position.set(side * (panelLen * 0.5 + 0.18), 0.02, 0.05);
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
    navLight.position.set(side * (panelLen * 0.5 + 0.4), 0.04, -0.1);
    wingGroup.add(navLight);
  }

  const flapPivot = new THREE.Group();
  flapPivot.position.set(side * -0.95, -0.04, 0.71);
  const flapMesh = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.09, 0.42), mats.accentMain);
  flapMesh.position.z = 0.21;
  flapMesh.castShadow = true;
  flapPivot.add(flapMesh);
  wingGroup.add(flapPivot);

  const aileronPivot = new THREE.Group();
  aileronPivot.position.set(side * 1.25 * spanScale, -0.03, 0.71);
  const aileronMesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.36), mats.bodyPrimary);
  aileronMesh.position.z = 0.18;
  aileronPivot.add(aileronMesh);
  wingGroup.add(aileronPivot);

  return { wingGroup, flapPivot, aileronPivot };
}

function makeSweptSlabGeo(pointsXZ, thickness) {
  const shape = new THREE.Shape();
  shape.moveTo(pointsXZ[0][0], pointsXZ[0][1]);
  for (let i = 1; i < pointsXZ.length; i += 1) {
    shape.lineTo(pointsXZ[i][0], pointsXZ[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, thickness * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

function makeVerticalFinGeo(pointsZY, thickness) {
  const shape = new THREE.Shape();
  shape.moveTo(pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i += 1) {
    shape.lineTo(pointsZY[i][0], pointsZY[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  // Map shape X->Z (aft), shape Y->Y (up), extrude Z->X (thickness)
  geo.rotateY(-Math.PI / 2);
  geo.translate(thickness * 0.5, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function buildJetWingAssembly(side, mats, { includeNavLight = true } = {}) {
  const wingGroup = new THREE.Group();

  // True swept delta outer wing (origin at x = side * 0.9, z = 0.25)
  const xTip = side * 3.85;
  const wingPts =
    side === 1
      ? [
          [0, -1.15],
          [xTip, 0.55],
          [xTip, 1.4],
          [0, 1.25],
        ]
      : [
          [0, 1.25],
          [xTip, 1.4],
          [xTip, 0.55],
          [0, -1.15],
        ];
  const deltaGeo = makeSweptSlabGeo(wingPts, 0.1);
  const deltaMesh = new THREE.Mesh(deltaGeo, mats.bodyPrimary);
  deltaMesh.castShadow = true;
  deltaMesh.receiveShadow = true;
  wingGroup.add(deltaMesh);

  // Squadron accent stripe along leading wing section
  const stripePts =
    side === 1
      ? [
          [side * 0.35, -0.78],
          [side * 3.3, 0.45],
          [side * 3.3, 0.72],
          [side * 0.35, -0.45],
        ]
      : [
          [side * 0.35, -0.45],
          [side * 3.3, 0.72],
          [side * 3.3, 0.45],
          [side * 0.35, -0.78],
        ];
  const stripeMesh = new THREE.Mesh(makeSweptSlabGeo(stripePts, 0.11), mats.accentMain);
  wingGroup.add(stripeMesh);

  // Wingtip missile rail + sleek air-to-air missile
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 1.25), mats.darkMetal);
  rail.position.set(xTip + side * 0.04, 0, 0.92);
  wingGroup.add(rail);

  const missileBody = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.65, 6), mats.bodyPrimary);
  missileBody.rotation.x = Math.PI / 2;
  missileBody.position.set(xTip + side * 0.08, -0.02, 0.85);
  wingGroup.add(missileBody);

  const missileTip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 6), mats.accentSecondary);
  missileTip.rotation.x = -Math.PI / 2;
  missileTip.position.set(xTip + side * 0.08, -0.02, -0.09);
  wingGroup.add(missileTip);

  if (includeNavLight) {
    const navMat = new THREE.MeshStandardMaterial({
      color: side === -1 ? 0xef4444 : 0x22c55e,
      emissive: side === -1 ? 0xef4444 : 0x22c55e,
      emissiveIntensity: 1.7,
    });
    const navLight = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), navMat);
    navLight.position.set(xTip + side * 0.04, 0.05, 0.45);
    wingGroup.add(navLight);
  }

  // Trailing-edge combat flap (inboard) & aileron (outboard)
  const flapPivot = new THREE.Group();
  flapPivot.position.set(side * 1.0, -0.01, 1.28);
  const flapMesh = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.42), mats.accentMain);
  flapMesh.position.z = 0.21;
  flapMesh.castShadow = true;
  flapPivot.add(flapMesh);
  wingGroup.add(flapPivot);

  const aileronPivot = new THREE.Group();
  aileronPivot.position.set(side * 2.85, -0.01, 1.35);
  const aileronMesh = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.065, 0.36), mats.bodyPrimary);
  aileronMesh.position.z = 0.18;
  aileronPivot.add(aileronMesh);
  wingGroup.add(aileronPivot);

  return { wingGroup, flapPivot, aileronPivot };
}

function buildHorizontalTailAssembly(side, mats, isJet = false) {
  const hGroup = new THREE.Group();
  if (isJet) {
    const xTip = side * 1.48;
    const hPts =
      side === 1
        ? [
            [0, -0.55],
            [xTip, 0.15],
            [xTip, 0.65],
            [0, 0.48],
          ]
        : [
            [0, 0.48],
            [xTip, 0.65],
            [xTip, 0.15],
            [0, -0.55],
          ];
    const stab = new THREE.Mesh(makeSweptSlabGeo(hPts, 0.08), mats.bodyPrimary);
    stab.castShadow = true;
    hGroup.add(stab);

    const elevPivot = new THREE.Group();
    elevPivot.position.set(side * 0.68, 0, 0.54);
    const elevMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.3), mats.accentMain);
    elevMesh.position.z = 0.15;
    elevPivot.add(elevMesh);
    hGroup.add(elevPivot);

    return { hGroup, elevPivot };
  }

  const stab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.11, 0.85), mats.bodyPrimary);
  stab.castShadow = true;
  hGroup.add(stab);

  const elevPivot = new THREE.Group();
  elevPivot.position.set(0, 0, 0.41);
  const elevMesh = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.36), mats.accentMain);
  elevMesh.position.z = 0.18;
  elevPivot.add(elevMesh);
  hGroup.add(elevPivot);

  return { hGroup, elevPivot };
}

function buildVerticalTailAssembly(mats, { includeBeacon = true, isJet = false } = {}) {
  const vGroup = new THREE.Group();
  if (isJet) {
    // Twin outward-canted swept vertical stabilizers (F-22 / Su-57 silhouette)
    const finGeo = makeVerticalFinGeo(
      [
        [-0.75, -0.6],
        [0.15, 0.92],
        [0.72, 0.92],
        [0.52, -0.6],
      ],
      0.09
    );

    const rudderPivots = [];
    for (const side of [-1, 1]) {
      const finHolder = new THREE.Group();
      finHolder.position.set(side * 0.56, 0, 0);
      finHolder.rotation.z = -side * 0.34; // Outward canted ~19.5 deg

      const finMesh = new THREE.Mesh(finGeo, mats.bodyPrimary);
      finMesh.castShadow = true;
      finHolder.add(finMesh);

      const tipStripe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.62), mats.accentMain);
      tipStripe.position.set(0, 0.84, 0.42);
      finHolder.add(tipStripe);

      const rPivot = new THREE.Group();
      rPivot.position.set(0, 0.12, 0.56);
      const rMesh = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.15, 0.32), mats.accentMain);
      rMesh.position.z = 0.16;
      rPivot.add(rMesh);
      finHolder.add(rPivot);
      rudderPivots.push(rPivot);

      vGroup.add(finHolder);
    }

    let beaconMat = null;
    if (includeBeacon) {
      beaconMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 0.2,
      });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), beaconMat);
      beacon.position.set(0.87, 0.92, 0.48);
      vGroup.add(beacon);
    }

    return { vGroup, rudderPivot: rudderPivots[0], rudderPivots, beaconMat };
  }

  const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.48, 1.05), mats.bodyPrimary);
  vStab.castShadow = true;
  vGroup.add(vStab);

  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, 0, 0.52);
  const rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.42, 0.44), mats.accentMain);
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

export function createDetachedWingMesh(side, type = 'cessna') {
  const mats = createMaterials(type);
  if (type === 'jet') {
    return buildJetWingAssembly(side, mats, { includeNavLight: false }).wingGroup;
  }
  const spanScale = type === 'seaplane' ? 1.07 : 1.0;
  return buildHighWingAssembly(side, mats, { spanScale, includeNavLight: false }).wingGroup;
}

export function createDetachedTailMesh(part, type = 'cessna') {
  const mats = createMaterials(type);
  const isJet = type === 'jet';
  if (part === 'leftHStab') return buildHorizontalTailAssembly(-1, mats, isJet).hGroup;
  if (part === 'rightHStab') return buildHorizontalTailAssembly(1, mats, isJet).hGroup;
  return buildVerticalTailAssembly(mats, { includeBeacon: false, isJet }).vGroup;
}

export function createAircraft(type = 'cessna', { isRemote = false } = {}) {
  const isJet = type === 'jet';
  const isSeaplane = type === 'seaplane';
  const isRoadster = type === 'roadster';
  const root = new THREE.Group();
  const mats = createMaterials(type);

  const blankScreenMat = isRemote ? new THREE.MeshBasicMaterial({ color: 0x0f172a }) : null;
  const pfdDisplay = !isRemote && !isRoadster ? createCockpitPfdDisplay() : null;
  const mfdDisplay = !isRemote && !isRoadster ? createCockpitMfdDisplay() : null;
  const teslaDisplay = !isRemote && isRoadster ? createTeslaCockpitDisplay() : null;
  const screenPfdMat = pfdDisplay ? new THREE.MeshBasicMaterial({ map: pfdDisplay.texture }) : blankScreenMat;
  const screenMfdMat = mfdDisplay ? new THREE.MeshBasicMaterial({ map: mfdDisplay.texture }) : blankScreenMat;
  const screenTeslaMat = teslaDisplay ? new THREE.MeshBasicMaterial({ map: teslaDisplay.texture }) : blankScreenMat;

  function makeWheelAssembly(radius, width = 0.18) {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 14), mats.tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.02, 10),
      isRoadster ? mats.accentMain : mats.bodyPrimary
    );
    hub.rotation.z = Math.PI / 2;
    wheelGroup.add(tire, hub);
    return wheelGroup;
  }

  if (isRoadster) {
    // --- TESLA ROADSTER (CRIMSON EV + SPACEX COLD-GAS THRUSTERS) ---
    // Sleek lower carbon chassis & front splitter
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.24, 4.42), mats.dashMat);
    chassis.position.set(0, -0.22, 0.0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    root.add(chassis);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.06, 0.42), mats.dashMat);
    splitter.position.set(0, -0.29, -2.14);
    root.add(splitter);

    // Sculpted crimson hood & nose
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.28, 1.55), mats.bodyPrimary);
    hood.position.set(0, 0.0, -1.45);
    hood.rotation.x = 0.1;
    hood.castShadow = true;
    root.add(hood);

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.26, 0.36), mats.bodyPrimary);
    frontBumper.position.set(0, -0.09, -2.14);
    frontBumper.castShadow = true;
    root.add(frontBumper);

    // Side doors & wide rear haunches (leaves open hollow cabin)
    for (const side of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 1.85), mats.bodyPrimary);
      door.position.set(side * 0.92, 0.06, -0.05);
      door.castShadow = true;
      root.add(door);

      const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 2.2), mats.dashMat);
      sideSkirt.position.set(side * 0.94, -0.2, 0.0);
      root.add(sideSkirt);

      const haunch = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 1.48), mats.bodyPrimary);
      haunch.position.set(side * 0.78, 0.12, 1.38);
      haunch.castShadow = true;
      root.add(haunch);

      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 0.07), mats.dashMat);
      aPillar.position.set(side * 0.82, 0.42, -0.58);
      aPillar.rotation.x = 0.88;
      aPillar.rotation.z = side * 0.08;
      root.add(aPillar);

      // LED Headlights
      const headLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.07, 0.06),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0xe0f2fe,
          emissiveIntensity: 1.8,
        })
      );
      headLight.position.set(side * 0.68, -0.02, -2.29);
      root.add(headLight);
    }

    // Rear deck & diffuser
    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.44, 1.42), mats.bodyPrimary);
    rearDeck.position.set(0, 0.12, 1.42);
    rearDeck.castShadow = true;
    root.add(rearDeck);

    const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.22, 0.22), mats.dashMat);
    rearDiffuser.position.set(0, -0.18, 2.16);
    root.add(rearDiffuser);

    // Full-width crimson LED taillight bar
    const tailLight = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.08, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 2.0,
      })
    );
    tailLight.position.set(0, 0.16, 2.15);
    root.add(tailLight);

    // Active rear aero spoiler (deploys with Flaps [F])
    const spoilerPivot = new THREE.Group();
    spoilerPivot.position.set(0, 0.36, 1.98);
    const spoilerBlade = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.05, 0.34), mats.dashMat);
    spoilerBlade.position.z = 0.06;
    spoilerBlade.castShadow = true;
    spoilerPivot.add(spoilerBlade);
    root.add(spoilerPivot);

    // Panoramic windshield & targa rollbar
    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 0.84), mats.glassMat);
    windshield.position.set(0, 0.42, -0.58);
    windshield.rotation.x = 0.88;
    root.add(windshield);

    const targaArch = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.1, 0.22), mats.dashMat);
    targaArch.position.set(0, 0.68, 0.56);
    targaArch.castShadow = true;
    root.add(targaArch);

    // Minimalist Roadster Cockpit + Floating Widescreen Tesla Touchscreen + Yoke Steering Wheel
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.2, 0.3), mats.dashMat);
    dash.position.set(0, 0.08, -0.86);
    root.add(dash);

    const mountArm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.14), mats.darkMetal);
    mountArm.position.set(-0.04, 0.2, -0.68);
    mountArm.rotation.x = -0.35;
    root.add(mountArm);

    const screenGroup = new THREE.Group();
    screenGroup.position.set(-0.04, 0.275, -0.61);
    screenGroup.rotation.order = 'YXZ';
    screenGroup.rotation.y = -0.18;
    screenGroup.rotation.x = -0.14;
    root.add(screenGroup);

    const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.238, 0.022), mats.interiorTrim);
    screenGroup.add(screenBezel);

    const centerScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.388, 0.216), screenTeslaMat);
    centerScreen.position.z = 0.012;
    screenGroup.add(centerScreen);

    // Driver steering yoke on left side (x = -0.42, clear of center touchscreen)
    const steerGroup = new THREE.Group();
    steerGroup.position.set(-0.42, 0.21, -0.55);
    steerGroup.rotation.x = -0.28;
    const steerBar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.046, 0.04), mats.interiorTrim);
    steerGroup.add(steerBar);
    for (const s of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.042), mats.interiorTrim);
      grip.position.set(s * 0.115, 0.04, 0);
      steerGroup.add(grip);
    }
    root.add(steerGroup);

    // Sport bucket seats
    for (const sx of [-0.4, 0.4]) {
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.48), mats.seatMat);
      cushion.position.set(sx, -0.05, -0.05);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.1), mats.seatMat);
      back.position.set(sx, 0.24, 0.22);
      back.rotation.x = -0.2;
      root.add(cushion, back);
    }

    // Twin SpaceX cold-gas thrusters in rear diffuser
    const thrusters = [];
    for (const tx of [-0.45, 0.45]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.25, 8), mats.interiorTrim);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(tx, -0.15, 2.24);
      root.add(pod);

      const plumeMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
      });
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.13, 1.35, 8), plumeMat);
      plume.rotation.x = Math.PI / 2;
      plume.position.set(tx, -0.15, 3.0);
      root.add(plume);
      thrusters.push(plume);
    }

    // 4 Bottom VTOL Air Thruster Pods (Q ascend / hover)
    const vtolBottomPlumes = [];
    for (const [bx, bz] of [[-0.68, -1.2], [0.68, -1.2], [-0.7, 1.2], [0.7, 1.2]]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.1, 8), mats.accentMain);
      pod.position.set(bx, -0.34, bz);
      root.add(pod);

      const bMat = new THREE.MeshBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0,
      });
      const bPlume = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.15, 8), bMat);
      bPlume.rotation.x = Math.PI;
      bPlume.position.set(bx, -0.92, bz);
      root.add(bPlume);
      vtolBottomPlumes.push(bPlume);
    }

    // 4 Side VTOL Attitude Air Thrusters (left & right side skirts)
    const vtolSidePlumes = [];
    for (const side of [-1, 1]) {
      for (const sz of [-0.85, 0.85]) {
        const port = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.08, 8), mats.accentMain);
        port.rotation.z = side * (Math.PI / 2);
        port.position.set(side * 1.03, -0.1, sz);
        root.add(port);

        const sMat = new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0,
        });
        const sPlume = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.72, 8), sMat);
        sPlume.rotation.z = -side * (Math.PI / 2);
        sPlume.position.set(side * 1.4, -0.1, sz);
        root.add(sPlume);
        vtolSidePlumes.push({ plume: sPlume, side, sz });
      }
    }

    // 4 Sport Wheels (retract into SpaceX hover-car mode with [G])
    const roadsterWheels = [];
    const wheelConfigs = [
      { side: -1, z: -1.36, front: true },
      { side: 1, z: -1.36, front: true },
      { side: -1, z: 1.34, front: false },
      { side: 1, z: 1.34, front: false },
    ];
    for (const wc of wheelConfigs) {
      const retractPivot = new THREE.Group();
      retractPivot.position.set(wc.side * 0.9, -0.38, wc.z);
      const steerPivot = new THREE.Group();
      const wheel = makeWheelAssembly(0.34, 0.24);
      steerPivot.add(wheel);
      retractPivot.add(steerPivot);
      root.add(retractPivot);
      roadsterWheels.push({ retractPivot, steerPivot, wheel, ...wc });
    }

    return {
      mesh: root,
      type,
      interactiveScreenMesh: centerScreen,
      interactiveDisplay: teslaDisplay,
      getWingWorldTransform(side, targetPos, targetQuat) {
        root.updateMatrixWorld(true);
        targetPos.copy(root.position);
        targetQuat.copy(root.quaternion);
      },
      getTailWorldTransform(part, targetPos, targetQuat) {
        root.updateMatrixWorld(true);
        targetPos.copy(root.position);
        targetQuat.copy(root.quaternion);
      },
      updateVisuals(state, dt, elapsed, navTelemetry, remotePlanes = []) {
        root.visible = !state.crashed;

        // Active aero wing angle
        spoilerPivot.rotation.x = THREE.MathUtils.degToRad(state.flapAngle * 0.65);

        // Steering yoke turns with roll/rudder
        steerGroup.rotation.z = -state.rollInput * 0.8 + state.rudderInput * 0.45;

        // Wheel spin, front steering & SpaceX hover-mode wheel tuck
        const retract = 1 - state.gearDeploy;
        const wheelSpin = (state.airspeedKnots * 0.514 / 0.34) * dt;
        for (const w of roadsterWheels) {
          w.retractPivot.rotation.z = -w.side * retract * 1.4;
          w.retractPivot.position.y = -0.38 + retract * 0.14;
          if (w.front) {
            w.steerPivot.rotation.y = state.rudderInput * 0.38;
          }
          if (state.onGround) {
            w.wheel.rotation.x -= wheelSpin;
          }
        }

        // SpaceX rear boost thruster glow
        const power = state.engineOn ? Math.max(0.08, state.throttle) : 0;
        for (const plume of thrusters) {
          plume.visible = state.engineOn && state.throttle > 0.03;
          plume.scale.set(0.7 + power * 0.5, 0.3 + power * 1.2, 0.7 + power * 0.5);
          plume.material.opacity = power * (0.65 + Math.sin(elapsed * 30) * 0.15);
        }

        // Bottom VTOL air thrusters (fire on Q ascend or low-speed hover)
        const hovering = state.engineOn && !state.onGround && !state.onWater && state.airspeedKnots < 55;
        const vtolUp = state.engineOn && state.vtolInput > 0;
        const bottomLevel = vtolUp ? 1.0 : hovering && state.vtolInput >= 0 ? 0.52 : 0;
        for (const bPlume of vtolBottomPlumes) {
          bPlume.visible = bottomLevel > 0.02;
          bPlume.scale.set(
            0.7 + bottomLevel * 0.45,
            0.35 + bottomLevel * 0.95 + Math.sin(elapsed * 36) * 0.1,
            0.7 + bottomLevel * 0.45
          );
          bPlume.material.opacity = bottomLevel * 0.78;
        }

        // Side VTOL air thrusters (fire on E descend, yaw/steering, or roll)
        for (const sp of vtolSidePlumes) {
          const descendFire = state.vtolInput < 0 ? 0.7 : 0;
          const yawFire = Math.max(0, -sp.side * Math.sign(sp.sz) * state.rudderInput) * 0.85;
          const rollFire = Math.max(0, -sp.side * state.rollInput) * 0.75;
          const level = state.engineOn ? Math.min(1, Math.max(descendFire, yawFire, rollFire)) : 0;
          sp.plume.visible = level > 0.05;
          sp.plume.scale.set(0.7 + level * 0.35, 0.4 + level * 0.9, 0.7 + level * 0.35);
          sp.plume.material.opacity = level * 0.75;
        }

        teslaDisplay?.render(state, navTelemetry, remotePlanes);
      },
    };
  }

  if (isJet) {
    // --- REDESIGNED SLEEK FIGHTER JET AIRFRAME (HOLLOW COCKPIT BAY) ---
    // Lower blended fuselage belly & cockpit floor tub (stays below y = -0.05)
    const fuselageCore = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.44, 5.45), mats.interiorTrim);
    fuselageCore.position.set(0, -0.27, 0.55);
    fuselageCore.castShadow = true;
    fuselageCore.receiveShadow = true;
    root.add(fuselageCore);

    // Aft upper deck (starts behind pilot seat at z = +0.20 so cockpit stays open)
    const upperDeckAft = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 3.0), mats.bodyPrimary);
    upperDeckAft.position.set(0, 0.11, 1.7);
    upperDeckAft.castShadow = true;
    root.add(upperDeckAft);

    // Forward nose fairing (ahead of windshield at z = -1.42)
    const noseFairing = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.32, 0.72), mats.bodyPrimary);
    noseFairing.position.set(0, 0.08, -1.78);
    noseFairing.castShadow = true;
    root.add(noseFairing);

    // Dorsal avionics spine behind cockpit (starts at z = +0.22)
    const dorsalSpine = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 3.1, 6), mats.bodyPrimary);
    dorsalSpine.rotation.x = Math.PI / 2;
    dorsalSpine.position.set(0, 0.34, 1.8);
    dorsalSpine.castShadow = true;
    root.add(dorsalSpine);

    // Cockpit bulkhead behind pilot seat
    const jetBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.62, 0.12), mats.interiorTrim);
    jetBulkhead.position.set(0, 0.18, 0.2);
    root.add(jetBulkhead);

    // Swept LERX (Leading-Edge Root Extensions) + angled side intakes + cockpit coaming walls
    for (const side of [-1, 1]) {
      const lerxPts =
        side === 1
          ? [
              [0.52, -1.95],
              [1.1, -0.65],
              [1.05, 0.55],
              [0.52, 0.55],
            ]
          : [
              [-0.52, 0.55],
              [-1.05, 0.55],
              [-1.1, -0.65],
              [-0.52, -1.95],
            ];
      const lerx = new THREE.Mesh(makeSweptSlabGeo(lerxPts, 0.14), mats.bodyPrimary);
      lerx.position.y = 0.02;
      lerx.castShadow = true;
      root.add(lerx);

      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 2.55), mats.darkMetal);
      intake.position.set(side * 0.72, -0.14, -0.35);
      intake.castShadow = true;
      root.add(intake);

      const intakeLip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.18), mats.accentMain);
      intakeLip.position.set(side * 0.72, 0.06, -1.58);
      root.add(intakeLip);

      const cockpitWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 1.75), mats.bodyPrimary);
      cockpitWall.position.set(side * 0.52, 0.12, -0.66);
      root.add(cockpitWall);

      const canopyRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 1.85), mats.interiorTrim);
      canopyRail.position.set(side * 0.49, 0.31, -0.66);
      root.add(canopyRail);
    }

    // Sharp needle nose radome + pitot probe (sloped cleanly below pilot eye level)
    const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.46, 2.95, 8), mats.bodyPrimary);
    noseCone.rotation.x = -Math.PI / 2;
    noseCone.scale.set(1.0, 1.0, 0.72);
    noseCone.position.set(0, -0.14, -3.15);
    noseCone.castShadow = true;
    root.add(noseCone);

    const radomeTip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.1, 8), mats.darkMetal);
    radomeTip.rotation.x = -Math.PI / 2;
    radomeTip.position.set(0, -0.14, -4.18);
    root.add(radomeTip);

    const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.65, 6), mats.darkMetal);
    pitot.rotation.x = Math.PI / 2;
    pitot.position.set(0, -0.14, -4.95);
    root.add(pitot);

    // Open-ended half-cylinder bubble canopy (clear forward sightline through HUD)
    const canopyDome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.5, 1.95, 10, 1, true, -Math.PI / 2, Math.PI),
      mats.glassMat
    );
    canopyDome.rotation.x = Math.PI / 2;
    canopyDome.scale.set(1.0, 1.0, 0.94);
    canopyDome.position.set(0, 0.36, -0.72);
    root.add(canopyDome);

    // Pilot ejection seat behind camera
    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.44), mats.seatMat);
    seatCushion.position.set(0, -0.02, -0.2);
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.1), mats.seatMat);
    seatBack.position.set(0, 0.3, 0.04);
    seatBack.rotation.x = -0.18;
    root.add(seatCushion, seatBack);

    // Cockpit dashboard + live PFD left panel + MFD + Fighter Glass HUD Combiner
    const dashBase = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.36, 0.36), mats.dashMat);
    dashBase.position.set(0, 0.12, -1.28);
    root.add(dashBase);

    const glareShield = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.045, 0.38), mats.interiorTrim);
    glareShield.position.set(0, 0.32, -1.27);
    root.add(glareShield);

    // Angled instrument console group so PFD/MFD face pilot cleanly
    const consoleGroup = new THREE.Group();
    consoleGroup.position.set(0, 0.21, -1.04);
    consoleGroup.rotation.x = -0.18;
    root.add(consoleGroup);

    const pfdFrame = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.03), mats.interiorTrim);
    pfdFrame.position.set(-0.23, 0, 0);
    consoleGroup.add(pfdFrame);

    const pfdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.22), screenPfdMat);
    pfdScreen.position.set(-0.23, 0, 0.017);
    consoleGroup.add(pfdScreen);

    const mfdFrame = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.03), mats.interiorTrim);
    mfdFrame.position.set(0.23, 0, 0);
    consoleGroup.add(mfdFrame);

    const mfdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.22), screenMfdMat);
    mfdScreen.position.set(0.23, 0, 0.017);
    consoleGroup.add(mfdScreen);

    // Transparent green fighter HUD combiner perched atop the glare shield
    const jetHudDisplay = isRemote ? null : createJetHudDisplay();
    const hudGlassMat = new THREE.MeshBasicMaterial({
      map: jetHudDisplay ? jetHudDisplay.texture : null,
      color: jetHudDisplay ? 0xffffff : 0x14532d,
      opacity: jetHudDisplay ? 1.0 : 0.35,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.28), hudGlassMat);
    hudGlass.position.set(0, 0.48, -1.16);
    hudGlass.rotation.x = -0.06;
    root.add(hudGlass);

    for (const side of [-1, 1]) {
      const hudStrut = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.28, 0.02), mats.darkMetal);
      hudStrut.position.set(side * 0.165, 0.46, -1.16);
      hudStrut.rotation.x = -0.06;
      root.add(hudStrut);
    }

    const yokeGroup = new THREE.Group();
    yokeGroup.position.set(0, -0.03, -0.82);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.26, 8), mats.darkMetal);
    const yokeWheel = new THREE.Group();
    yokeWheel.add(stick);
    yokeGroup.add(yokeWheel);
    root.add(yokeGroup);

    const throttleShaft = new THREE.Group();
    throttleShaft.position.set(-0.38, 0.02, -0.9);
    const tArm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), mats.darkMetal);
    tArm.position.y = 0.07;
    throttleShaft.add(tArm);
    root.add(throttleShaft);

    // Wing Center Section & Detachable Swept Delta Wings
    const wingCenter = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.11, 2.45), mats.bodyPrimary);
    wingCenter.position.set(0, 0.0, 0.3);
    wingCenter.castShadow = true;
    root.add(wingCenter);

    const leftWingAsm = buildJetWingAssembly(-1, mats, { includeNavLight: true });
    leftWingAsm.wingGroup.position.set(-0.92, 0.0, 0.25);
    root.add(leftWingAsm.wingGroup);

    const rightWingAsm = buildJetWingAssembly(1, mats, { includeNavLight: true });
    rightWingAsm.wingGroup.position.set(0.92, 0.0, 0.25);
    root.add(rightWingAsm.wingGroup);

    const leftStub = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.09, 1.15), mats.darkMetal);
    leftStub.position.set(-1.05, 0.0, 0.25);
    leftStub.visible = false;
    root.add(leftStub);

    const rightStub = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.09, 1.15), mats.darkMetal);
    rightStub.position.set(1.05, 0.0, 0.25);
    rightStub.visible = false;
    root.add(rightStub);

    // Swept Horizontal Stabilators & Twin Canted Vertical Fins
    const leftHStabAsm = buildHorizontalTailAssembly(-1, mats, true);
    leftHStabAsm.hGroup.position.set(-0.62, 0.0, 4.35);
    root.add(leftHStabAsm.hGroup);

    const rightHStabAsm = buildHorizontalTailAssembly(1, mats, true);
    rightHStabAsm.hGroup.position.set(0.62, 0.0, 4.35);
    root.add(rightHStabAsm.hGroup);

    const vTailAsm = buildVerticalTailAssembly(mats, { includeBeacon: true, isJet: true });
    vTailAsm.vGroup.position.set(0, 0.72, 4.05);
    root.add(vTailAsm.vGroup);

    const leftTailStub = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.55), mats.darkMetal);
    leftTailStub.position.set(-0.62, 0.0, 4.35);
    leftTailStub.visible = false;
    root.add(leftTailStub);

    const rightTailStub = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.55), mats.darkMetal);
    rightTailStub.position.set(0.62, 0.0, 4.35);
    rightTailStub.visible = false;
    root.add(rightTailStub);

    const vTailStub = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.72), mats.darkMetal);
    vTailStub.position.set(0, 0.28, 4.05);
    vTailStub.visible = false;
    root.add(vTailStub);

    // Twin Jet Exhaust Nozzles + Dual-Layer Afterburner Plumes
    const afterburners = [];
    for (const side of [-0.36, 0.36]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.65, 10), mats.darkMetal);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(side, -0.06, 3.55);
      root.add(nozzle);

      const abMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0,
      });
      const abCone = new THREE.Mesh(new THREE.ConeGeometry(0.21, 1.9, 10), abMat);
      abCone.rotation.x = Math.PI / 2;
      abCone.position.set(side, -0.06, 4.75);
      root.add(abCone);
      afterburners.push(abCone);
    }

    // Fighter Tricycle Gear
    const noseGearPivot = new THREE.Group();
    noseGearPivot.position.set(0, -0.45, -2.05);
    const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.64, 6), mats.darkMetal);
    noseStrut.position.y = -0.32;
    noseGearPivot.add(noseStrut);
    const noseWheel = makeWheelAssembly(0.2);
    noseWheel.position.y = -0.59;
    noseGearPivot.add(noseWheel);
    root.add(noseGearPivot);

    const mainGearPivots = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.64, -0.42, 0.45);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.74, 0.14), mats.darkMetal);
      strut.position.set(side * 0.28, -0.3, 0);
      strut.rotation.z = side * 0.52;
      strut.castShadow = true;
      pivot.add(strut);
      const wheel = makeWheelAssembly(0.25);
      wheel.position.set(side * 0.52, -0.57, 0);
      pivot.add(wheel);
      root.add(pivot);
      mainGearPivots.push({ pivot, side });
    }

    return {
      mesh: root,
      type,
      interactiveScreenMesh: mfdScreen,
      interactiveDisplay: mfdDisplay,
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
      updateVisuals(state, dt, elapsed, navTelemetry, remotePlanes = []) {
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

        const flapRad = THREE.MathUtils.degToRad(state.flapAngle);
        leftWingAsm.flapPivot.rotation.x = flapRad;
        rightWingAsm.flapPivot.rotation.x = flapRad;

        leftWingAsm.aileronPivot.rotation.x = state.rollInput * 0.45;
        rightWingAsm.aileronPivot.rotation.x = -state.rollInput * 0.45;
        leftHStabAsm.elevPivot.rotation.x = -state.pitchInput * 0.5;
        rightHStabAsm.elevPivot.rotation.x = -state.pitchInput * 0.5;
        for (const rPivot of vTailAsm.rudderPivots) {
          rPivot.rotation.y = -state.rudderInput * 0.5;
        }

        yokeWheel.rotation.z = -state.rollInput * 0.4;
        yokeGroup.rotation.x = -state.pitchInput * 0.35;
        throttleShaft.rotation.x = -state.throttle * 0.7 + 0.35;

        // Afterburner flame cone scales with engine & throttle
        const abPower = state.engineOn ? Math.max(0, (state.throttle - 0.15) / 0.85) : 0;
        for (const ab of afterburners) {
          ab.visible = abPower > 0.02;
          ab.scale.set(0.8 + abPower * 0.4, 0.3 + abPower * 1.15, 0.8 + abPower * 0.4);
          ab.material.opacity = abPower * (0.65 + Math.sin(elapsed * 32) * 0.15);
          ab.material.color.setHex(abPower > 0.75 ? 0x38bdf8 : 0xf97316);
        }

        const retract = 1 - state.gearDeploy;
        noseGearPivot.rotation.x = retract * 1.45;
        noseGearPivot.position.y = -0.45 + retract * 0.25;
        for (const { pivot, side } of mainGearPivots) {
          pivot.rotation.z = -side * retract * 1.38;
          pivot.position.y = -0.42 + retract * 0.22;
        }

        const strobe = Math.sin(elapsed * 7.5) > 0.85 ? 2.4 : 0.15;
        vTailAsm.beaconMat.emissiveIntensity = strobe;

        pfdDisplay?.render(state, navTelemetry);
        mfdDisplay?.render(state, navTelemetry, remotePlanes);
        jetHudDisplay?.render(state, navTelemetry);
      },
    };
  }

  // --- CESSNA SKYTRAINER & AQUASKIMMER SEAPLANE SHARED CABIN SHELL ---
  const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.24, 3.1), mats.bodyPrimary);
  cabinFloor.position.set(0, -0.46, 0.15);
  cabinFloor.castShadow = true;
  cabinFloor.receiveShadow = true;
  root.add(cabinFloor);

  for (const side of [-1, 1]) {
    const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 3.1), mats.bodyPrimary);
    lowerWall.position.set(side * 0.66, -0.1, 0.15);
    lowerWall.castShadow = true;
    lowerWall.receiveShadow = true;
    root.add(lowerWall);

    const doorTrim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 2.7), mats.interiorTrim);
    doorTrim.position.set(side * 0.6, -0.1, 0.15);
    root.add(doorTrim);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 4.9), mats.accentMain);
    stripe.position.set(side * 0.72, -0.12, 0.7);
    root.add(stripe);

    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.96, 0.075), mats.bodyPrimary);
    aPillar.position.set(side * 0.63, 0.56, -1.04);
    aPillar.rotation.x = 0.72;
    aPillar.rotation.z = side * 0.05;
    aPillar.castShadow = true;
    root.add(aPillar);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.76, 0.09), mats.bodyPrimary);
    bPillar.position.set(side * 0.65, 0.5, 0.35);
    bPillar.castShadow = true;
    root.add(bPillar);

    const rearSide = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.76, 0.92), mats.bodyPrimary);
    rearSide.position.set(side * 0.66, 0.5, 1.24);
    rearSide.castShadow = true;
    root.add(rearSide);
  }

  const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.28, 0.14), mats.interiorTrim);
  bulkhead.position.set(0, 0.18, 1.62);
  bulkhead.castShadow = true;
  root.add(bulkhead);

  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 2.42), mats.bodyPrimary);
  cabinRoof.position.set(0, 0.88, 0.46);
  cabinRoof.castShadow = true;
  root.add(cabinRoof);

  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.96), mats.glassMat);
  windshield.position.set(0, 0.56, -1.04);
  windshield.rotation.x = 0.72;
  root.add(windshield);

  for (const side of [-1, 1]) {
    const frontSideGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.72), mats.glassMat);
    frontSideGlass.position.set(side * 0.67, 0.49, -0.24);
    frontSideGlass.rotation.y = side * (Math.PI / 2);
    root.add(frontSideGlass);

    const midSideGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.7), mats.glassMat);
    midSideGlass.position.set(side * 0.67, 0.49, 0.58);
    midSideGlass.rotation.y = side * (Math.PI / 2);
    root.add(midSideGlass);
  }

  // --- Cockpit Interior ---
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.46, 0.42), mats.dashMat);
  dashBase.position.set(0, 0.05, -1.16);
  root.add(dashBase);

  const glareShield = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.055, 0.48), mats.interiorTrim);
  glareShield.position.set(0, 0.29, -1.15);
  root.add(glareShield);

  const pfdFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.03), mats.interiorTrim);
  pfdFrame.position.set(-0.26, 0.13, -0.95);
  root.add(pfdFrame);

  const pfdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.37, 0.225), screenPfdMat);
  pfdScreen.position.set(-0.26, 0.13, -0.933);
  root.add(pfdScreen);

  const mfdFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.03), mats.interiorTrim);
  mfdFrame.position.set(0.26, 0.13, -0.95);
  root.add(mfdFrame);

  const mfdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.22), screenMfdMat);
  mfdScreen.position.set(0.26, 0.13, -0.933);
  root.add(mfdScreen);

  const compass = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.08), mats.dashMat);
  compass.position.set(0, 0.35, -1.04);
  root.add(compass);

  const consolePedestal = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.56), mats.interiorTrim);
  consolePedestal.position.set(0, -0.22, -0.92);
  root.add(consolePedestal);

  const throttleShaft = new THREE.Group();
  throttleShaft.position.set(0.03, -0.1, -0.95);
  const leverArm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.16, 0.025), mats.darkMetal);
  leverArm.position.y = 0.08;
  const leverKnob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), mats.dashMat);
  leverKnob.position.y = 0.16;
  throttleShaft.add(leverArm, leverKnob);
  root.add(throttleShaft);

  const yokeGroup = new THREE.Group();
  yokeGroup.position.set(0, 0.06, -0.82);
  const yokeCol = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 8), mats.darkMetal);
  yokeCol.rotation.x = Math.PI / 2;
  yokeCol.position.z = -0.14;
  yokeGroup.add(yokeCol);

  const yokeWheel = new THREE.Group();
  const yokeBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.03), mats.dashMat);
  yokeWheel.add(yokeBar);
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.13, 0.036), mats.dashMat);
    grip.position.set(side * 0.13, 0.045, 0);
    yokeWheel.add(grip);
  }
  yokeGroup.add(yokeWheel);
  root.add(yokeGroup);

  for (const side of [-0.32, 0.32]) {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.46), mats.seatMat);
    cushion.position.set(side, -0.3, -0.22);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.1), mats.seatMat);
    backrest.position.set(side, 0.02, 0.02);
    backrest.rotation.x = -0.14;
    root.add(cushion, backrest);
  }

  const cowling = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.84, 1.45), mats.bodyPrimary);
  cowling.position.set(0, -0.12, -2.05);
  cowling.castShadow = true;
  root.add(cowling);

  const cowlCap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.7, 0.35), mats.accentMain);
  cowlCap.position.set(0, -0.12, -2.8);
  root.add(cowlCap);

  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.7, 3.6, 6), mats.bodyPrimary);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 0.1, 3.45);
  tailBoom.castShadow = true;
  root.add(tailBoom);

  // --- Propeller ---
  const propellerGroup = new THREE.Group();
  propellerGroup.position.set(0, -0.1, -3.02);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 8), mats.darkMetal);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.18;
  propellerGroup.add(spinner);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.95, 0.04), mats.darkMetal);
  blade.castShadow = true;
  propellerGroup.add(blade);

  for (const dir of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.18, 0.045), mats.accentSecondary);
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

  // --- High Main Wing ---
  const spanScale = isSeaplane ? 1.07 : 1.0;
  const wingCenter = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 1.45), mats.bodyPrimary);
  wingCenter.position.set(0, 0.88, -0.15);
  wingCenter.castShadow = true;
  wingCenter.receiveShadow = true;
  root.add(wingCenter);

  const leftWingAsm = buildHighWingAssembly(-1, mats, { spanScale, includeNavLight: true });
  leftWingAsm.wingGroup.position.set(-3.0 * spanScale, 0.88, -0.15);
  root.add(leftWingAsm.wingGroup);

  const rightWingAsm = buildHighWingAssembly(1, mats, { spanScale, includeNavLight: true });
  rightWingAsm.wingGroup.position.set(3.0 * spanScale, 0.88, -0.15);
  root.add(rightWingAsm.wingGroup);

  const leftStub = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.72), mats.darkMetal);
  leftStub.position.set(-0.84, 0.88, -0.15);
  leftStub.rotation.z = 0.08;
  leftStub.visible = false;
  root.add(leftStub);

  const rightStub = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.72), mats.darkMetal);
  rightStub.position.set(0.84, 0.88, -0.15);
  rightStub.rotation.z = -0.08;
  rightStub.visible = false;
  root.add(rightStub);

  // --- Empennage ---
  const hStabCenter = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.85), mats.bodyPrimary);
  hStabCenter.position.set(0, 0.28, 4.95);
  hStabCenter.castShadow = true;
  root.add(hStabCenter);

  const leftHStabAsm = buildHorizontalTailAssembly(-1, mats, false);
  leftHStabAsm.hGroup.position.set(-0.95, 0.28, 4.95);
  root.add(leftHStabAsm.hGroup);

  const rightHStabAsm = buildHorizontalTailAssembly(1, mats, false);
  rightHStabAsm.hGroup.position.set(0.95, 0.28, 4.95);
  root.add(rightHStabAsm.hGroup);

  const vTailAsm = buildVerticalTailAssembly(mats, { includeBeacon: true, isJet: false });
  vTailAsm.vGroup.position.set(0, 0.98, 4.88);
  root.add(vTailAsm.vGroup);

  const leftTailStub = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.48), mats.darkMetal);
  leftTailStub.position.set(-0.27, 0.28, 4.95);
  leftTailStub.visible = false;
  root.add(leftTailStub);

  const rightTailStub = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.48), mats.darkMetal);
  rightTailStub.position.set(0.27, 0.28, 4.95);
  rightTailStub.visible = false;
  root.add(rightTailStub);

  const vTailStub = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.62), mats.darkMetal);
  vTailStub.position.set(0, 0.32, 4.88);
  vTailStub.visible = false;
  root.add(vTailStub);

  // --- Landing Gear (Fixed Pontoons + Retractable Wheels for Seaplane, or Retractable Tricycle for Cessna) ---
  const floatWheelPivots = [];
  let noseGearPivot = null;
  const mainGearPivots = [];

  if (isSeaplane) {
    for (const side of [-1, 1]) {
      const floatX = side * 0.78;
      // Fixed pontoon float (never retracts!)
      const pontoon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 4.5), mats.bodyPrimary);
      pontoon.position.set(floatX, -1.25, 0.05);
      pontoon.castShadow = true;
      pontoon.receiveShadow = true;
      root.add(pontoon);

      const pontoonStripe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 4.2), mats.accentSecondary);
      pontoonStripe.position.set(floatX, -1.2, 0.05);
      root.add(pontoonStripe);

      const bow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.68, 4), mats.accentMain);
      bow.rotation.x = -Math.PI / 2;
      bow.rotation.z = Math.PI / 4;
      bow.position.set(floatX, -1.23, -2.45);
      root.add(bow);

      // Fixed struts attaching float to fuselage
      for (const fz of [-0.95, 0.85]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 0.1), mats.darkMetal);
        strut.position.set(side * 0.64, -0.82, fz);
        strut.rotation.z = side * 0.28;
        root.add(strut);
      }

      // Amphibious retractable wheels ONLY (tuck into the pontoons)
      for (const [wz, rad] of [[-1.75, 0.16], [0.72, 0.18]]) {
        const wheelPivot = new THREE.Group();
        wheelPivot.position.set(floatX, -1.32, wz);
        const wStrut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.06), mats.darkMetal);
        wStrut.position.y = -0.1;
        const wheel = makeWheelAssembly(rad);
        wheel.position.y = -0.18;
        wheelPivot.add(wStrut, wheel);
        root.add(wheelPivot);
        floatWheelPivots.push(wheelPivot);
      }
    }
  } else {
    noseGearPivot = new THREE.Group();
    noseGearPivot.position.set(0, -0.45, -1.95);
    const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.68, 6), mats.darkMetal);
    noseStrut.position.y = -0.34;
    noseGearPivot.add(noseStrut);
    const noseWheel = makeWheelAssembly(0.22);
    noseWheel.position.y = -0.61;
    noseGearPivot.add(noseWheel);
    root.add(noseGearPivot);

    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.62, -0.42, 0.35);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.78, 0.14), mats.darkMetal);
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
  }

  return {
    mesh: root,
    type,
    interactiveScreenMesh: mfdScreen,
    interactiveDisplay: mfdDisplay,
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
    updateVisuals(state, dt, elapsed, navTelemetry, remotePlanes = []) {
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

      const rps = (state.rpm / 60) * 0.55;
      propellerGroup.rotation.z += rps * dt * Math.PI * 2;
      propBlur.material.opacity = Math.min(0.45, Math.max(0, (state.rpm - 550) / 2200));

      const flapRad = THREE.MathUtils.degToRad(state.flapAngle);
      leftWingAsm.flapPivot.rotation.x = flapRad;
      rightWingAsm.flapPivot.rotation.x = flapRad;

      leftWingAsm.aileronPivot.rotation.x = state.rollInput * 0.42;
      rightWingAsm.aileronPivot.rotation.x = -state.rollInput * 0.42;
      leftHStabAsm.elevPivot.rotation.x = -state.pitchInput * 0.45;
      rightHStabAsm.elevPivot.rotation.x = -state.pitchInput * 0.45;
      vTailAsm.rudderPivot.rotation.y = -state.rudderInput * 0.48;

      yokeWheel.rotation.z = -state.rollInput * 0.75;
      yokeGroup.position.z = -0.82 + state.pitchInput * 0.08;
      throttleShaft.rotation.x = -state.throttle * 0.7 + 0.35;

      const retract = 1 - state.gearDeploy;
      if (isSeaplane) {
        // Only the amphibious wheels retract upward into the fixed pontoons
        for (const wp of floatWheelPivots) {
          wp.rotation.x = retract * 1.52;
          wp.position.y = -1.32 + retract * 0.16;
        }
      } else {
        noseGearPivot.rotation.x = retract * 1.45;
        noseGearPivot.position.y = -0.45 + retract * 0.25;
        for (const { pivot, side } of mainGearPivots) {
          pivot.rotation.z = -side * retract * 1.38;
          pivot.position.y = -0.42 + retract * 0.22;
        }
      }

      const strobe = Math.sin(elapsed * 7.5) > 0.85 ? 2.4 : 0.15;
      vTailAsm.beaconMat.emissiveIntensity = strobe;

      pfdDisplay?.render(state, navTelemetry);
      mfdDisplay?.render(state, navTelemetry, remotePlanes);
    },
  };
}
