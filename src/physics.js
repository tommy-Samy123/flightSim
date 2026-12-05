import * as THREE from 'three';
import { AIRCRAFT_GEAR_HEIGHT } from './aircraft.js';
import { getTerrainHeight, isOnPavedSurface, RUNWAY } from './world.js';

const FLAP_STEPS = [0, 15, 35];
const MPS_TO_KNOTS = 1.94384;
const METERS_TO_FEET = 3.28084;
const MPS_TO_FPM = 196.85;

// Oleo-strut suspension tuning (static sag ~0.21 m under 1050 kg)
const GEAR_SPRING_K = 48000;
const GEAR_DAMPER_C = 9600;
const GEAR_STATIC_SAG = 0.214;
const GEAR_MAX_TRAVEL = 0.44;
const BOUNCE_THRESHOLD_MPS = 2.25; // ~443 FPM descent rate triggers a bounce

// Airframe collision hitboxes (wingtip edges, roof, tail fin, nose, tail skid)
const AIRFRAME_CONTACTS = [
  { name: 'leftWingtip', local: new THREE.Vector3(-5.65, 0.9, -0.15), restitution: 0.62, isWingtip: true },
  { name: 'rightWingtip', local: new THREE.Vector3(5.65, 0.9, -0.15), restitution: 0.62, isWingtip: true },
  { name: 'cabinRoof', local: new THREE.Vector3(0, 0.94, 0.2), restitution: 0.35, isWingtip: false },
  { name: 'tailTop', local: new THREE.Vector3(0, 1.78, 5.1), restitution: 0.42, isWingtip: false },
  { name: 'noseTop', local: new THREE.Vector3(0, 0.25, -2.85), restitution: 0.38, isWingtip: false },
  { name: 'tailSkid', local: new THREE.Vector3(0, -0.24, 4.95), restitution: 0.45, isWingtip: false },
];

export function createFlightPhysics() {
  const mass = 1050; // kg (Cessna-class light single)
  const gravity = 9.81;
  const maxThrust = 6200; // N
  const wingArea = 16.2; // m^2
  const airDensity = 1.225;

  const position = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const angVel = new THREE.Vector3(); // world-space collision/rebound angular velocity
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Reusable math temporaries
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const force = new THREE.Vector3();
  const qTemp = new THREE.Quaternion();
  const pWorld = new THREE.Vector3();
  const rWorld = new THREE.Vector3();
  const vPoint = new THREE.Vector3();
  const contactForce = new THREE.Vector3();
  const torque = new THREE.Vector3();
  const angAxis = new THREE.Vector3();
  const axisX = new THREE.Vector3(1, 0, 0);
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, -1);

  const state = {
    position,
    velocity,
    quaternion,
    engineOn: false,
    throttle: 0, // 0..1
    rpm: 0,
    flapIndex: 0,
    flapAngle: 0, // smoothed degrees
    targetFlapAngle: 0,
    gearDown: true,
    gearDeploy: 1, // 1 = down, 0 = up
    gearBlockedTimer: 0,
    onGround: true,
    onGear: true,
    invertedOnGround: false,
    onPaved: true,
    stalling: false,
    brakes: false,
    bounceTimer: 0,
    lastBounceFpm: 0,
    bounceLabel: 'BOUNCE',
    airspeedKnots: 0,
    altitudeFeet: 0,
    aglFeet: 0,
    verticalSpeedFpm: 0,
    headingDeg: 360,
    pitchDeg: 0,
    rollDeg: 0,
    pitchInput: 0,
    rollInput: 0,
    rudderInput: 0,
    runwayDistanceNm: 0,
  };

  function reset() {
    const startZ = RUNWAY.startZ - 45;
    const groundY = getTerrainHeight(0, startZ);
    position.set(0, groundY + AIRCRAFT_GEAR_HEIGHT, startZ);
    velocity.set(0, 0, 0);
    angVel.set(0, 0, 0);
    quaternion.identity(); // Facing -Z (Heading 360 / North)

    state.engineOn = false;
    state.throttle = 0;
    state.rpm = 0;
    state.flapIndex = 0;
    state.targetFlapAngle = 0;
    state.flapAngle = 0;
    state.gearDown = true;
    state.gearDeploy = 1;
    state.gearBlockedTimer = 0;
    state.onGround = true;
    state.onGear = true;
    state.invertedOnGround = false;
    state.onPaved = true;
    state.stalling = false;
    state.brakes = false;
    state.bounceTimer = 0;
    state.lastBounceFpm = 0;
    state.bounceLabel = 'BOUNCE';
    state.airspeedKnots = 0;
    state.altitudeFeet = 0;
    state.aglFeet = 0;
    state.verticalSpeedFpm = 0;
    state.headingDeg = 360;
    state.pitchDeg = 0;
    state.rollDeg = 0;
  }

  reset();

  function stepSub(subDt, input) {
    // Basis vectors
    forward.set(0, 0, -1).applyQuaternion(quaternion).normalize();
    right.set(1, 0, 0).applyQuaternion(quaternion).normalize();
    up.set(0, 1, 0).applyQuaternion(quaternion).normalize();

    const speed = velocity.length();
    const forwardSpeed = Math.max(0, velocity.dot(forward));

    // Rotational dynamics
    if (state.onGear) {
      // Ground steering with rudder (A/D) proportional to rolling speed
      const steerSpeedFactor = Math.min(1, speed / 6.5);
      const yawAngle = input.rudder * 0.95 * steerSpeedFactor * subDt;
      if (Math.abs(yawAngle) > 1e-6) {
        qTemp.setFromAxisAngle(axisY, yawAngle);
        quaternion.premultiply(qTemp);
      }

      // Smooth nose rotation starting around 22+ KTS so pilot can raise the nose before liftoff
      const rotateAuthority = Math.max(0, Math.min(1, (forwardSpeed - 11) / 13));
      const pitchRate = input.pitch * 0.78 * rotateAuthority;
      qTemp.setFromAxisAngle(axisX, pitchRate * subDt);
      quaternion.multiply(qTemp);

      // Keep wings level on upright landing gear (never used when inverted)
      euler.setFromQuaternion(quaternion, 'YXZ');
      euler.z *= Math.exp(-9.5 * subDt);
      euler.x = Math.max(-0.04, Math.min(0.24, euler.x));
      quaternion.setFromEuler(euler);
    } else if (!state.onGround) {
      // Airborne flight control authority scales smoothly with airspeed
      const airAuthority = Math.max(0.18, Math.min(1.05, forwardSpeed / 26));

      const pitchRate = input.pitch * 0.88 * airAuthority;
      qTemp.setFromAxisAngle(axisX, pitchRate * subDt);
      quaternion.multiply(qTemp);

      const rollRate = input.roll * 1.75 * airAuthority;
      qTemp.setFromAxisAngle(axisZ, rollRate * subDt);
      quaternion.multiply(qTemp);

      euler.setFromQuaternion(quaternion, 'YXZ');
      const bankTurnYaw = Math.sin(euler.z) * 0.34 * Math.min(1, forwardSpeed / 25);
      const yawRate = input.rudder * 0.72 * airAuthority + bankTurnYaw;
      qTemp.setFromAxisAngle(axisY, yawRate * subDt);
      quaternion.premultiply(qTemp);
    }

    // Apply collision angular velocity and decay smoothly
    const angSpeed = angVel.length();
    if (angSpeed > 1e-5) {
      angAxis.copy(angVel).divideScalar(angSpeed);
      qTemp.setFromAxisAngle(angAxis, angSpeed * subDt);
      quaternion.premultiply(qTemp);
    }
    angVel.multiplyScalar(Math.exp(-5.2 * subDt));

    quaternion.normalize();

    // Recompute basis after rotation
    forward.set(0, 0, -1).applyQuaternion(quaternion).normalize();
    right.set(1, 0, 0).applyQuaternion(quaternion).normalize();
    up.set(0, 1, 0).applyQuaternion(quaternion).normalize();

    // Forces: gravity + thrust
    force.set(0, -mass * gravity, 0);

    const thrustMag = state.engineOn ? (state.rpm / 2600) * maxThrust : 0;
    force.addScaledVector(forward, thrustMag);

    // Aerodynamic lift & drag
    const vForward = velocity.dot(forward);
    const vUp = velocity.dot(up);
    const vRight = velocity.dot(right);
    const aoa = vForward > 2 ? -Math.atan2(vUp, vForward) : 0;

    const flapFraction = state.flapAngle / 35;
    const flapLift = flapFraction * 0.3;
    const baseCl = 0.22 + flapLift + aoa * 2.95;
    const clampedCl = Math.max(-0.7, Math.min(1.42, baseCl));

    // Gentle stall envelope below ~39 KTS (lower with flaps deployed)
    const stallSpeed = 20.0 - flapFraction * 4.2;
    let stallFactor = 1.0;
    if (!state.onGround && forwardSpeed < stallSpeed) {
      stallFactor = Math.max(0.22, Math.pow(forwardSpeed / stallSpeed, 1.5));
      state.stalling = state.aglFeet > 15;
      qTemp.setFromAxisAngle(axisX, -0.32 * (1 - stallFactor) * subDt);
      quaternion.multiply(qTemp);
    } else {
      state.stalling = false;
    }

    const dynamicPressure = 0.5 * airDensity * forwardSpeed * forwardSpeed * wingArea;
    const liftMag = dynamicPressure * clampedCl * stallFactor;
    force.addScaledVector(up, liftMag);

    // Parasitic + Induced + Flaps + Gear Drag
    const cd0 = 0.028 + flapFraction * 0.036 + state.gearDeploy * 0.022;
    const cdInduced = 0.052 * clampedCl * clampedCl;
    const dragMag = 0.5 * airDensity * speed * speed * wingArea * (cd0 + cdInduced);
    if (speed > 0.05) {
      force.addScaledVector(velocity, -dragMag / speed);
    }

    // Side-slip keel damping & vertical weathervane damping (airborne or upright on gear)
    if (!state.invertedOnGround) {
      force.addScaledVector(right, -vRight * (state.onGear ? 3400 : 1150));
      if (!state.onGround) {
        force.addScaledVector(up, -vUp * 380);
      }
    }

    // --- 1. Upright Landing Gear Suspension & High-FPM Bounce ---
    const isUprightEnoughForGear = up.y > 0.65;
    const gearDeployed = state.gearDeploy > 0.45;
    const terrainY = getTerrainHeight(position.x, position.z);
    state.onPaved = isOnPavedSurface(position.x, position.z);

    let gearContact = false;
    if (isUprightEnoughForGear) {
      const gearClearance = gearDeployed ? AIRCRAFT_GEAR_HEIGHT : 0.58;
      const unloadedContactY = terrainY + gearClearance + GEAR_STATIC_SAG;
      const penetration = unloadedContactY - position.y;
      const wasAirborne = !state.onGround;

      if (penetration > 0) {
        const impactSpeed = -velocity.y;
        if (wasAirborne && impactSpeed > BOUNCE_THRESHOLD_MPS) {
          const excess = impactSpeed - 1.9;
          const restitution = gearDeployed ? 0.55 : 0.28;
          velocity.y = Math.min(9.5, excess * restitution + 1.15);
          position.y = unloadedContactY + 0.02;
          state.lastBounceFpm = Math.round(impactSpeed * MPS_TO_FPM);
          state.bounceLabel = 'BOUNCE';
          state.bounceTimer = 1.8;

          qTemp.setFromAxisAngle(axisX, Math.min(0.08, impactSpeed * 0.012));
          quaternion.multiply(qTemp);
          quaternion.normalize();
        } else {
          const springForce = penetration * GEAR_SPRING_K - velocity.y * GEAR_DAMPER_C;
          if (springForce > 0) {
            force.y += springForce;
          }
          gearContact = true;
        }
      }
    }

    // --- 2. Wingtip Edge & Inverted/Airframe Hitboxes ---
    let airframeContact = false;
    let maxAirframePen = 0;

    for (let i = 0; i < AIRFRAME_CONTACTS.length; i += 1) {
      const pt = AIRFRAME_CONTACTS[i];
      pWorld.copy(pt.local).applyQuaternion(quaternion).add(position);
      rWorld.copy(pWorld).sub(position);

      const localGroundY = getTerrainHeight(pWorld.x, pWorld.z);
      const pen = localGroundY - pWorld.y;

      if (pen > 0) {
        airframeContact = true;
        if (pen > maxAirframePen) {
          maxAirframePen = pen;
        }

        // Point velocity vPoint = velocity + angVel x rWorld
        vPoint.crossVectors(angVel, rWorld).add(velocity);

        let fn = Math.max(0, pen * 36000 - vPoint.y * 4600);
        if (vPoint.y < -1.6) {
          // Crisp upward bounce at the wingtip edge or airframe impact point
          fn += (-vPoint.y - 1.3) * 16500 * pt.restitution;
          if (pt.isWingtip && state.bounceTimer <= 0.2) {
            state.lastBounceFpm = Math.round(Math.abs(vPoint.y) * MPS_TO_FPM);
            state.bounceLabel = 'WINGTIP BOUNCE';
            state.bounceTimer = 1.6;
          }
        }
        fn = Math.min(80000, fn);

        // Tangential scrape friction at the contact point
        const scrapeScale = pt.isWingtip ? 1200 : 1850;
        const fx = Math.max(-18000, Math.min(18000, -vPoint.x * scrapeScale));
        const fz = Math.max(-18000, Math.min(18000, -vPoint.z * scrapeScale));

        contactForce.set(fx, fn, fz);
        force.add(contactForce);

        // Rotational torque tau = rWorld x contactForce
        torque.crossVectors(rWorld, contactForce);
        angVel.addScaledVector(torque, subDt / 2400);
      }
    }

    if (angVel.lengthSq() > 20.25) {
      angVel.setLength(4.5);
    }

    state.onGear = gearContact && gearDeployed && isUprightEnoughForGear;
    state.onGround = gearContact || airframeContact;
    state.invertedOnGround = airframeContact && up.y < 0.25;

    // Integrate velocity & position
    velocity.addScaledVector(force, subDt / mass);
    position.addScaledVector(velocity, subDt);

    // Prevent deep sinking on extreme impacts without snapping inverted planes upright
    if (maxAirframePen > 0.08) {
      position.y += (maxAirframePen - 0.08) * 0.65;
      if (velocity.y < 0) {
        velocity.y *= 0.4;
      }
    }

    if (isUprightEnoughForGear) {
      const gearClearance = gearDeployed ? AIRCRAFT_GEAR_HEIGHT : 0.58;
      const postTerrainY = getTerrainHeight(position.x, position.z);
      const minBottomY = postTerrainY + gearClearance + GEAR_STATIC_SAG - GEAR_MAX_TRAVEL;
      if (position.y < minBottomY) {
        position.y = minBottomY;
        if (velocity.y < 0) velocity.y = 0;
      }
    }

    // Rolling resistance, brakes, and scrape friction on ground
    if (state.onGround) {
      let totalFriction;
      if (state.onGear) {
        const surfaceFriction = state.onPaved ? 0.016 : 0.075;
        const brakeFriction = input.brakes ? 0.36 : 0;
        totalFriction = surfaceFriction + brakeFriction;
      } else {
        // Belly or inverted roof/wingtip scrape
        totalFriction = 0.32 + (input.brakes ? 0.2 : 0);
      }

      const horizSpeed = Math.hypot(velocity.x, velocity.z);
      if (horizSpeed > 0.01) {
        const decel = Math.min(horizSpeed, totalFriction * gravity * subDt * 2.2);
        const scale = (horizSpeed - decel) / horizSpeed;
        velocity.x *= scale;
        velocity.z *= scale;
      } else {
        velocity.x = 0;
        velocity.z = 0;
      }
    }
  }

  return {
    state,
    reset,
    toggleEngine() {
      state.engineOn = !state.engineOn;
      return state.engineOn;
    },
    cycleFlaps() {
      state.flapIndex = (state.flapIndex + 1) % FLAP_STEPS.length;
      state.targetFlapAngle = FLAP_STEPS[state.flapIndex];
      return state.targetFlapAngle;
    },
    toggleGear() {
      // Weight-on-wheels squat switch blocks retracting gear while on the ground
      if (state.onGround && state.gearDown) {
        state.gearBlockedTimer = 1.4;
        return state.gearDown;
      }
      state.gearDown = !state.gearDown;
      return state.gearDown;
    },
    step(dt, input) {
      // 1. Update throttle, engine RPM, flaps, gear transit, and feedback timers
      if (input.throttleDelta !== 0) {
        state.throttle = Math.max(0, Math.min(1, state.throttle + input.throttleDelta * 0.48 * dt));
      }

      const targetRpm = state.engineOn ? 680 + state.throttle * 1920 : 0;
      const rpmRate = state.engineOn ? 3.2 : 1.4;
      state.rpm += (targetRpm - state.rpm) * (1 - Math.exp(-rpmRate * dt));

      state.flapAngle += (state.targetFlapAngle - state.flapAngle) * (1 - Math.exp(-5.0 * dt));

      const targetGear = state.gearDown ? 1 : 0;
      const gearStep = dt * 0.85;
      if (state.gearDeploy < targetGear) {
        state.gearDeploy = Math.min(targetGear, state.gearDeploy + gearStep);
      } else if (state.gearDeploy > targetGear) {
        state.gearDeploy = Math.max(targetGear, state.gearDeploy - gearStep);
      }

      if (state.gearBlockedTimer > 0) {
        state.gearBlockedTimer = Math.max(0, state.gearBlockedTimer - dt);
      }
      if (state.bounceTimer > 0) {
        state.bounceTimer = Math.max(0, state.bounceTimer - dt);
      }

      state.pitchInput = input.pitch;
      state.rollInput = input.roll;
      state.rudderInput = input.rudder;
      state.brakes = input.brakes;

      // 2. Fixed-cap physics substeps for smooth spring-damper suspension & airframe collision
      const subSteps = Math.max(1, Math.ceil(dt / 0.01));
      const subDt = dt / subSteps;
      for (let i = 0; i < subSteps; i += 1) {
        stepSub(subDt, input);
      }

      // 3. Keep aircraft inside world bounds softly
      const maxRange = 2600;
      if (Math.abs(position.x) > maxRange) {
        position.x = Math.sign(position.x) * maxRange;
        velocity.x *= -0.2;
      }
      if (position.z > maxRange - 350) {
        position.z = maxRange - 350;
        velocity.z *= -0.2;
      } else if (position.z < -maxRange - 350) {
        position.z = -maxRange - 350;
        velocity.z *= -0.2;
      }

      // 4. Telemetry outputs
      euler.setFromQuaternion(quaternion, 'YXZ');
      let hdg = ((-THREE.MathUtils.radToDeg(euler.y)) % 360 + 360) % 360;
      if (hdg === 0) hdg = 360;

      const terrainY = getTerrainHeight(position.x, position.z);
      const gearClearance = state.gearDeploy > 0.45 ? AIRCRAFT_GEAR_HEIGHT : 0.58;
      const speed = velocity.length();

      state.airspeedKnots = Math.round(speed * MPS_TO_KNOTS);
      state.altitudeFeet = Math.round((position.y - AIRCRAFT_GEAR_HEIGHT) * METERS_TO_FEET);
      state.aglFeet = Math.max(0, Math.round((position.y - terrainY - gearClearance) * METERS_TO_FEET));
      state.verticalSpeedFpm = Math.round(velocity.y * MPS_TO_FPM);
      state.headingDeg = Math.round(hdg);
      state.pitchDeg = THREE.MathUtils.radToDeg(euler.x);
      state.rollDeg = THREE.MathUtils.radToDeg(euler.z);

      const distToRwyMeters = Math.hypot(position.x - RUNWAY.centerX, position.z - RUNWAY.centerZ);
      state.runwayDistanceNm = distToRwyMeters / 1852;
    },
  };
}
