import * as THREE from 'three';

export const AIRCRAFT_GEAR_HEIGHT = 1.28; // Distance from fuselage origin to wheel bottom when gear is down

export function createAircraft() {
  const root = new THREE.Group();

  const bodyWhite = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    flatShading: true,
    roughness: 0.45,
    metalness: 0.1,
  });
  const stripeBlue = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    flatShading: true,
    roughness: 0.4,
    metalness: 0.15,
  });
  const stripeAmber = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    flatShading: true,
    roughness: 0.4,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    flatShading: true,
    roughness: 0.5,
    metalness: 0.55,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    flatShading: true,
    roughness: 0.9,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.1,
    metalness: 0.7,
    transparent: true,
    opacity: 0.65,
  });

  // --- Fuselage ---
  // Main cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.32, 3.1), bodyWhite);
  cabin.position.set(0, 0.08, 0.15);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  root.add(cabin);

  // Side livery accent stripes
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 4.9), stripeBlue);
    stripe.position.set(side * 0.72, -0.05, 0.7);
    root.add(stripe);
  }

  // Windshield & cabin side windows
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.72, 0.95), glassMat);
  windshield.position.set(0, 0.48, -1.25);
  windshield.rotation.x = 0.58;
  root.add(windshield);

  const sideWindow = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.48, 2.0), glassMat);
  sideWindow.position.set(0, 0.34, 0.15);
  root.add(sideWindow);

  // Engine Cowling (Nose toward -Z)
  const cowling = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.92, 1.45), bodyWhite);
  cowling.position.set(0, -0.04, -2.05);
  cowling.castShadow = true;
  root.add(cowling);

  const cowlCap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.78, 0.35), stripeBlue);
  cowlCap.position.set(0, -0.04, -2.8);
  root.add(cowlCap);

  // Tapered Tail Boom
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.72, 3.6, 6), bodyWhite);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 0.14, 3.45);
  tailBoom.castShadow = true;
  root.add(tailBoom);

  // --- Propeller ---
  const propellerGroup = new THREE.Group();
  propellerGroup.position.set(0, -0.04, -3.02);

  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.48, 8), darkMetal);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.18;
  propellerGroup.add(spinner);

  const bladeGeo = new THREE.BoxGeometry(0.16, 1.95, 0.04);
  const blade = new THREE.Mesh(bladeGeo, darkMetal);
  blade.castShadow = true;
  propellerGroup.add(blade);

  const bladeTipMat = stripeAmber;
  for (const dir of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.18, 0.045), bladeTipMat);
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
  const wingCenter = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.16, 1.45), bodyWhite);
  wingCenter.position.set(0, 0.78, -0.15);
  wingCenter.castShadow = true;
  wingCenter.receiveShadow = true;
  root.add(wingCenter);

  // Wingtip fairings + Nav Lights
  const navPorts = [];
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 1.32), stripeBlue);
    tip.position.set(side * 5.45, 0.8, -0.1);
    tip.castShadow = true;
    root.add(tip);

    // Wing Struts
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.2), darkMetal);
    strut.position.set(side * 2.0, 0.25, -0.15);
    strut.rotation.y = Math.PI / 2;
    strut.rotation.x = side * 0.55;
    root.add(strut);

    // Nav light (Red Port / Green Starboard)
    const navMat = new THREE.MeshStandardMaterial({
      color: side === -1 ? 0xef4444 : 0x22c55e,
      emissive: side === -1 ? 0xef4444 : 0x22c55e,
      emissiveIntensity: 1.5,
    });
    const navLight = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), navMat);
    navLight.position.set(side * 5.68, 0.82, -0.25);
    root.add(navLight);
    navPorts.push(navLight);
  }

  // Articulated Flaps (inboard trailing edge)
  const leftFlapPivot = new THREE.Group();
  leftFlapPivot.position.set(-2.05, 0.74, 0.56);
  const leftFlapMesh = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.09, 0.42), stripeBlue);
  leftFlapMesh.position.z = 0.21;
  leftFlapMesh.castShadow = true;
  leftFlapPivot.add(leftFlapMesh);
  root.add(leftFlapPivot);

  const rightFlapPivot = new THREE.Group();
  rightFlapPivot.position.set(2.05, 0.74, 0.56);
  const rightFlapMesh = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.09, 0.42), stripeBlue);
  rightFlapMesh.position.z = 0.21;
  rightFlapMesh.castShadow = true;
  rightFlapPivot.add(rightFlapMesh);
  root.add(rightFlapPivot);

  // Articulated Ailerons (outboard trailing edge)
  const leftAileronPivot = new THREE.Group();
  leftAileronPivot.position.set(-4.25, 0.75, 0.56);
  const leftAileronMesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.36), bodyWhite);
  leftAileronMesh.position.z = 0.18;
  leftAileronPivot.add(leftAileronMesh);
  root.add(leftAileronPivot);

  const rightAileronPivot = new THREE.Group();
  rightAileronPivot.position.set(4.25, 0.75, 0.56);
  const rightAileronMesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.36), bodyWhite);
  rightAileronMesh.position.z = 0.18;
  rightAileronPivot.add(rightAileronMesh);
  root.add(rightAileronPivot);

  // --- Empennage (Tail Surfaces) ---
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.11, 0.85), bodyWhite);
  hStab.position.set(0, 0.32, 4.95);
  hStab.castShadow = true;
  root.add(hStab);

  const elevatorPivot = new THREE.Group();
  elevatorPivot.position.set(0, 0.32, 5.36);
  const elevatorMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.36), stripeBlue);
  elevatorMesh.position.z = 0.18;
  elevatorPivot.add(elevatorMesh);
  root.add(elevatorPivot);

  const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.48, 1.05), bodyWhite);
  vStab.position.set(0, 1.02, 4.88);
  vStab.castShadow = true;
  root.add(vStab);

  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, 1.02, 5.4);
  const rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.42, 0.44), stripeBlue);
  rudderMesh.position.z = 0.22;
  rudderPivot.add(rudderMesh);
  root.add(rudderPivot);

  // Tail Strobe Beacon
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.2,
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), beaconMat);
  beacon.position.set(0, 1.8, 5.25);
  root.add(beacon);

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
    updateVisuals(state, dt, elapsed) {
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
      elevatorPivot.rotation.x = -state.pitchInput * 0.45;
      rudderPivot.rotation.y = -state.rudderInput * 0.48;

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
    },
  };
}
