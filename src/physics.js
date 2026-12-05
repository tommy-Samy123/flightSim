import * as THREE from 'three';
import { AIRCRAFT_GEAR_HEIGHT } from './aircraft.js';
import { getTerrainHeight, isOnPavedSurface, RUNWAY } from './world.js';

const FLAP_STEPS = [0, 15, 35];
const MPS_TO_KNOTS = 1.94384;
const METERS_TO_FEET = 3.28084;
const MPS_TO_FPM = 196.85;
const WATER_LEVEL = -3.0;

// Oleo-strut suspension tuning (static sag ~0.214 m under 1050 kg)
const GEAR_SPRING_K = 48000;
const GEAR_DAMPER_C = 11500;
const GEAR_STATIC_SAG = 0.214;
const GEAR_MAX_TRAVEL = 0.44;

// Land touchdown thresholds (with landing gear deployed)
const BOUNCE_THRESHOLD_MPS = 2.15; // ~423 FPM triggers a bounce
const HARD_CRASH_MPS = 5.33;       // ~1050 FPM destroys the landing gear & explodes

// Water touchdown thresholds (must be softer than land; exceeding these sinks the aircraft)
const WATER_SAFE_GEAR_UP_MPS = 2.6;   // ~512 FPM max safe water landing (gear up)
const WATER_SAFE_GEAR_DOWN_MPS = 1.45; // ~285 FPM max safe water skim (gear down)

// Wing impact probes (mid-panel and tip)
const LEFT_WING_PROBES = [
  new THREE.Vector3(-3.3, 0.88, -0.15),
  new THREE.Vector3(-5.55, 0.9, -0.15),
];
const RIGHT_WING_PROBES = [
  new THREE.Vector3(3.3, 0.88, -0.15),
  new THREE.Vector3(5.55, 0.9, -0.15),
];

// Tail fin impact probes (horizontal stabilizers & vertical fin)
const LEFT_HTAIL_PROBES = [
  new THREE.Vector3(-1.25, 0.28, 5.15),
  new THREE.Vector3(-1.66, 0.28, 5.35),
];
const RIGHT_HTAIL_PROBES = [
  new THREE.Vector3(1.25, 0.28, 5.15),
  new THREE.Vector3(1.66, 0.28, 5.35),
];
const VTAIL_PROBES = [
  new THREE.Vector3(0, 1.38, 5.25),
  new THREE.Vector3(0, 1.74, 5.2),
];
const VENTRAL_TAIL_PROBE = new THREE.Vector3(0, -0.02, 4.95);

// Main body crash probes: any contact with solid ground explodes the airframe
const BODY_CRASH_PROBES = [
  { label: 'TOP', local: new THREE.Vector3(0, 0.92, 0.2), isBelly: false },
  { label: 'LEFT SIDE', local: new THREE.Vector3(-0.7, 0.05, 0.1), isBelly: false },
  { label: 'RIGHT SIDE', local: new THREE.Vector3(0.7, 0.05, 0.1), isBelly: false },
  { label: 'NOSE', local: new THREE.Vector3(0, -0.1, -2.92), isBelly: false },
  { label: 'BELLY', local: new THREE.Vector3(0, -0.54, -1.2), isBelly: true },
  { label: 'BELLY', local: new THREE.Vector3(0, -0.54, 0.8), isBelly: true },
];

export function createFlightPhysics() {
  const mass = 1050; // kg (Cessna-class light single)
  const gravity = 9.81;
  const maxStaticThrust = 3950; // N
  const wingArea = 16.2; // m^2
  const airDensity = 1.225;

  const position = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const angVel = new THREE.Vector3(); // world-space collision impulse angular velocity
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Smoothed body-space control angular rates (rad/s)
  let bodyPitchRate = 0;
  let bodyRollRate = 0;
  let bodyYawRate = 0;
  let waterSprayAccum = 0;

  // Reusable math temporaries
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const force = new THREE.Vector3();
  const qTemp = new THREE.Quaternion();
  const pWorld = new THREE.Vector3();
  const liftDir = new THREE.Vector3();
  const angAxis = new THREE.Vector3();
  const axisX = new THREE.Vector3(1, 0, 0);
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, -1);

  const pendingEvents = [];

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
    onWater: false,
    onPaved: true,
    stalling: false,
    brakes: false,
    crashed: false,
    crashReason: '',
    sinking: false,
    sinkReason: '',
    leftWingClipped: false,
    rightWingClipped: false,
    leftTailClipped: false,
    rightTailClipped: false,
    vTailClipped: false,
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

  function getSurfaceHeight(x, z) {
    return Math.max(getTerrainHeight(x, z), WATER_LEVEL);
  }

  function triggerCrash(reason) {
    if (state.crashed) return;
    state.crashed = true;
    state.sinking = false;
    state.crashReason = reason;
    state.engineOn = false;
    state.stalling = false;
    pendingEvents.push({
      type: 'explode',
      position: position.clone(),
      velocity: velocity.clone(),
      reason,
    });
    velocity.set(0, 0, 0);
    angVel.set(0, 0, 0);
  }

  function triggerSinking(reason) {
    if (state.sinking || state.crashed) return;
    state.sinking = true;
    state.onWater = true;
    state.onGround = false;
    state.onGear = false;
    state.sinkReason = reason;
    state.engineOn = false;
    state.stalling = false;
    pendingEvents.push({
      type: 'waterSplash',
      position: position.clone(),
      velocity: velocity.clone(),
      heavy: true,
    });
  }

  function reset() {
    const startZ = RUNWAY.startZ - 45;
    const groundY = getTerrainHeight(0, startZ);
    position.set(0, groundY + AIRCRAFT_GEAR_HEIGHT, startZ);
    velocity.set(0, 0, 0);
    angVel.set(0, 0, 0);
    quaternion.identity(); // Facing -Z (Heading 360 / North)

    bodyPitchRate = 0;
    bodyRollRate = 0;
    bodyYawRate = 0;
    waterSprayAccum = 0;
    pendingEvents.length = 0;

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
    state.onWater = false;
    state.onPaved = true;
    state.stalling = false;
    state.brakes = false;
    state.crashed = false;
    state.crashReason = '';
    state.sinking = false;
    state.sinkReason = '';
    state.leftWingClipped = false;
    state.rightWingClipped = false;
    state.leftTailClipped = false;
    state.rightTailClipped = false;
    state.vTailClipped = false;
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

  function checkWingStrikes(speed) {
    const sides = [
      { side: -1, clippedKey: 'leftWingClipped', probes: LEFT_WING_PROBES, label: 'LEFT WING CLIPPED' },
      { side: 1, clippedKey: 'rightWingClipped', probes: RIGHT_WING_PROBES, label: 'RIGHT WING CLIPPED' },
    ];

    for (const s of sides) {
      if (state[s.clippedKey]) continue;

      for (let i = 0; i < s.probes.length; i += 1) {
        pWorld.copy(s.probes[i]).applyQuaternion(quaternion).add(position);
        const surfY = getSurfaceHeight(pWorld.x, pWorld.z);
        if (surfY - pWorld.y > 0.01) {
          state[s.clippedKey] = true;
          pendingEvents.push({ type: 'wingClip', side: s.side });

          // Physical reaction: upward/inward kick + yaw/roll impulse toward clipped wing
          velocity.y = Math.max(velocity.y, 1.4);
          bodyYawRate += -s.side * Math.min(0.9, 0.25 + speed * 0.018);
          bodyRollRate += s.side * 0.65;
          angVel.y += -s.side * 0.45;

          state.lastBounceFpm = Math.round(Math.abs(velocity.y) * MPS_TO_FPM);
          state.bounceLabel = s.label;
          state.bounceTimer = 2.4;
          break;
        }
      }
    }
  }

  function checkTailFinCollisions(speed) {
    // 1. Left & Right Horizontal Tail Fins
    const hTailSides = [
      { side: -1, part: 'leftHStab', clippedKey: 'leftTailClipped', probes: LEFT_HTAIL_PROBES, label: 'LEFT TAIL FIN CLIPPED' },
      { side: 1, part: 'rightHStab', clippedKey: 'rightTailClipped', probes: RIGHT_HTAIL_PROBES, label: 'RIGHT TAIL FIN CLIPPED' },
    ];

    for (const t of hTailSides) {
      if (state[t.clippedKey]) continue;
      for (let i = 0; i < t.probes.length; i += 1) {
        pWorld.copy(t.probes[i]).applyQuaternion(quaternion).add(position);
        const surfY = getSurfaceHeight(pWorld.x, pWorld.z);
        if (surfY - pWorld.y > 0.01) {
          state[t.clippedKey] = true;
          pendingEvents.push({ type: 'tailClip', part: t.part });

          // Tail fin impact lifts tail (nose-down pitch kick) and twists yaw/roll
          velocity.y = Math.max(velocity.y, 1.0);
          bodyPitchRate -= 0.38;
          bodyRollRate += t.side * 0.42;
          bodyYawRate += -t.side * Math.min(0.55, 0.15 + speed * 0.01);

          state.bounceLabel = t.label;
          state.bounceTimer = 2.2;
          break;
        }
      }
    }

    // 2. Vertical Tail Fin (clips on upright/side graze; inverted ground strike explodes)
    if (!state.vTailClipped) {
      for (let i = 0; i < VTAIL_PROBES.length; i += 1) {
        pWorld.copy(VTAIL_PROBES[i]).applyQuaternion(quaternion).add(position);
        const terrainY = getTerrainHeight(pWorld.x, pWorld.z);
        const surfY = Math.max(terrainY, WATER_LEVEL);
        if (surfY - pWorld.y > 0.015) {
          if (up.y < 0.25 && terrainY >= WATER_LEVEL) {
            triggerCrash('BODY IMPACT (TAIL FIN)');
            return true;
          }
          state.vTailClipped = true;
          pendingEvents.push({ type: 'tailClip', part: 'vTail' });
          bodyYawRate += (Math.random() > 0.5 ? 1 : -1) * 0.5;
          bodyPitchRate -= 0.25;
          state.bounceLabel = 'VERTICAL FIN CLIPPED';
          state.bounceTimer = 2.2;
          break;
        }
      }
    }

    // 3. Ventral tail-boom scrape/strike on extreme pitch-up near solid ground
    pWorld.copy(VENTRAL_TAIL_PROBE).applyQuaternion(quaternion).add(position);
    const tailTerrainY = getTerrainHeight(pWorld.x, pWorld.z);
    if (tailTerrainY >= WATER_LEVEL) {
      const tailPen = tailTerrainY - pWorld.y;
      if (tailPen > 0.01 && up.y > 0.65) {
        if (-velocity.y >= 4.5) {
          triggerCrash('SEVERE TAIL STRIKE');
          return true;
        }
        // Physical tail-strike rebound: pushes tail up (nose pitches down) and adds scrape drag
        position.y += tailPen * 0.7;
        if (velocity.y < 0) velocity.y = Math.min(1.6, -velocity.y * 0.35 + 0.45);
        bodyPitchRate = Math.min(bodyPitchRate, -0.36);
        velocity.x *= 0.992;
        velocity.z *= 0.992;
        if (state.bounceTimer <= 0.2) {
          state.lastBounceFpm = Math.round(Math.abs(velocity.y) * MPS_TO_FPM);
          state.bounceLabel = 'TAIL STRIKE';
          state.bounceTimer = 1.8;
        }
      }
    }

    return false;
  }

  function checkBodyCrash(gearDeployed, isUprightForGear) {
    for (let i = 0; i < BODY_CRASH_PROBES.length; i += 1) {
      const pt = BODY_CRASH_PROBES[i];
      pWorld.copy(pt.local).applyQuaternion(quaternion).add(position);
      const terrainY = getTerrainHeight(pWorld.x, pWorld.z);
      if (terrainY < WATER_LEVEL) {
        // Water impacts are handled by buoyancy/sinking logic, not land explosions
        continue;
      }
      if (terrainY - pWorld.y > 0.015) {
        if (pt.isBelly && !gearDeployed) {
          triggerCrash('BELLY IMPACT · GEAR UP');
        } else if (!isUprightForGear) {
          triggerCrash(`BODY IMPACT (${pt.label})`);
        } else {
          triggerCrash(`AIRFRAME IMPACT (${pt.label})`);
        }
        return true;
      }
    }
    return false;
  }

  function stepSinking(subDt) {
    const seabedY = getTerrainHeight(position.x, position.z);
    const targetRestY = seabedY + 0.58;

    // Water drag quickly arrests forward motion while plane floods and sinks
    velocity.x *= Math.exp(-2.8 * subDt);
    velocity.z *= Math.exp(-2.8 * subDt);
    const sinkRate = position.y > targetRestY ? -1.05 : 0;
    velocity.y += (sinkRate - velocity.y) * (1 - Math.exp(-2.4 * subDt));
    position.addScaledVector(velocity, subDt);

    if (position.y < targetRestY) {
      position.y = targetRestY;
      velocity.set(0, 0, 0);
    }

    // Settle nose-down slightly as it sinks beneath the surface
    euler.setFromQuaternion(quaternion, 'YXZ');
    euler.x += (-0.22 - euler.x) * (1 - Math.exp(-1.5 * subDt));
    euler.z += (0.14 - euler.z) * (1 - Math.exp(-1.2 * subDt));
    quaternion.setFromEuler(euler);
  }

  function stepSub(subDt, input) {
    if (state.crashed) return;
    if (state.sinking) {
      stepSinking(subDt);
      return;
    }

    // Basis vectors
    forward.set(0, 0, -1).applyQuaternion(quaternion).normalize();
    right.set(1, 0, 0).applyQuaternion(quaternion).normalize();
    up.set(0, 1, 0).applyQuaternion(quaternion).normalize();

    const speed = velocity.length();
    const forwardSpeed = Math.max(0, velocity.dot(forward));
    const terrainY = getTerrainHeight(position.x, position.z);
    const groundY = Math.max(terrainY, WATER_LEVEL);
    const overWater = terrainY < WATER_LEVEL;
    state.onPaved = !overWater && isOnPavedSurface(position.x, position.z);

    // 1. Rotational Dynamics (smooth, damped rates; degraded if tail fins are clipped)
    const rateResponse = 1 - Math.exp(-7.5 * subDt);
    const yawResponse = 1 - Math.exp(-6.0 * subDt);

    let tailPitchScale = 1.0;
    if (state.leftTailClipped && state.rightTailClipped) {
      tailPitchScale = 0.24;
    } else if (state.leftTailClipped || state.rightTailClipped) {
      tailPitchScale = 0.58;
    }
    const vTailScale = state.vTailClipped ? 0.12 : 1.0;

    if (state.onGear) {
      // Ground steering with rudder (A/D) proportional to rolling speed
      const steerSpeedFactor = Math.min(1, speed / 7.5);
      const targetSteerYaw = input.rudder * 0.56 * steerSpeedFactor;
      bodyYawRate += (targetSteerYaw - bodyYawRate) * yawResponse;
      if (Math.abs(bodyYawRate) > 1e-5) {
        qTemp.setFromAxisAngle(axisY, bodyYawRate * subDt);
        quaternion.premultiply(qTemp);
      }

      // Smooth nose rotation past ~21 KTS; tricycle gear weight settles nose when stick released
      euler.setFromQuaternion(quaternion, 'YXZ');
      const rotateAuthority = Math.max(0, Math.min(1, (forwardSpeed - 10.5) / 13.5));
      const noseRestoring = input.pitch <= 0.05 ? -euler.x * 2.2 : 0;
      const targetPitch = input.pitch * 0.42 * rotateAuthority * tailPitchScale + noseRestoring;
      bodyPitchRate += (targetPitch - bodyPitchRate) * rateResponse;
      qTemp.setFromAxisAngle(axisX, bodyPitchRate * subDt);
      quaternion.multiply(qTemp);

      // Gentle roll damping on landing gear without violent instant snap
      bodyRollRate *= Math.exp(-12 * subDt);
      euler.setFromQuaternion(quaternion, 'YXZ');
      euler.z *= Math.exp(-8.5 * subDt);
      euler.x = Math.max(-0.045, Math.min(0.2, euler.x));
      quaternion.setFromEuler(euler);
    } else {
      // Airborne / Water flight control authority
      const airAuthority = Math.min(1.0, Math.max(0.06, (forwardSpeed - 3.5) / 30));

      // Asymmetric roll drag/drop if one wing has been clipped off
      let wingClipRollBias = 0;
      if (state.leftWingClipped && !state.rightWingClipped) {
        wingClipRollBias = -0.82 * airAuthority;
      } else if (state.rightWingClipped && !state.leftWingClipped) {
        wingClipRollBias = 0.82 * airAuthority;
      }

      // Nose-heavy drift if horizontal tail fins are lost
      const tailPitchBias =
        state.leftTailClipped || state.rightTailClipped ? -0.14 * (1 - tailPitchScale) * airAuthority : 0;

      // Gentle dihedral self-leveling when stick is neutral and bank < 38 deg
      euler.setFromQuaternion(quaternion, 'YXZ');
      let dihedralRoll = 0;
      if (Math.abs(input.roll) < 0.04 && up.y > 0.5 && Math.abs(euler.z) < 0.66) {
        dihedralRoll = euler.z * 0.14 * airAuthority;
      }

      const targetPitch = input.pitch * 0.44 * airAuthority * tailPitchScale + tailPitchBias;
      const targetRoll = input.roll * 0.88 * airAuthority + wingClipRollBias + dihedralRoll;
      const targetYaw = input.rudder * 0.36 * airAuthority * vTailScale;

      bodyPitchRate += (targetPitch - bodyPitchRate) * rateResponse;
      bodyRollRate += (targetRoll - bodyRollRate) * rateResponse;
      bodyYawRate += (targetYaw - bodyYawRate) * yawResponse;

      qTemp.setFromAxisAngle(axisX, bodyPitchRate * subDt);
      quaternion.multiply(qTemp);
      qTemp.setFromAxisAngle(axisZ, bodyRollRate * subDt);
      quaternion.multiply(qTemp);

      // Coordinated bank-turn yaw (reduced if vertical tail fin is lost)
      euler.setFromQuaternion(quaternion, 'YXZ');
      const bankTurnYaw =
        Math.sin(euler.z) * 0.22 * vTailScale * Math.max(0, up.y) * Math.min(1, forwardSpeed / 26);
      const totalYawRate = bodyYawRate + bankTurnYaw;
      qTemp.setFromAxisAngle(axisY, totalYawRate * subDt);
      quaternion.premultiply(qTemp);
    }

    // Apply collision angular velocity and decay smoothly
    const angSpeed = angVel.length();
    if (angSpeed > 1e-5) {
      angAxis.copy(angVel).divideScalar(angSpeed);
      qTemp.setFromAxisAngle(angAxis, angSpeed * subDt);
      quaternion.premultiply(qTemp);
    }
    angVel.multiplyScalar(Math.exp(-5.0 * subDt));
    quaternion.normalize();

    // Recompute basis after rotation
    forward.set(0, 0, -1).applyQuaternion(quaternion).normalize();
    right.set(1, 0, 0).applyQuaternion(quaternion).normalize();
    up.set(0, 1, 0).applyQuaternion(quaternion).normalize();

    // 2. Forces: Gravity + Propeller Thrust (tapers realistically with airspeed)
    force.set(0, -mass * gravity, 0);

    const vForward = velocity.dot(forward);
    const vUp = velocity.dot(up);
    const vRight = velocity.dot(right);
    const airForwardSpeed = Math.max(0, vForward);

    const thrustFalloff = Math.max(0.36, 1 - airForwardSpeed / 105);
    const thrustMag = state.engineOn ? (state.rpm / 2600) * maxStaticThrust * thrustFalloff : 0;
    force.addScaledVector(forward, thrustMag);

    // 3. Aerodynamic Lift (perpendicular to relative wind), Ground Effect & Drag
    const aoa = airForwardSpeed > 2 ? -Math.atan2(vUp, airForwardSpeed) : 0;

    const flapFraction = state.flapAngle / 35;
    const flapLift = flapFraction * 0.36;
    const baseCl = 0.25 + flapLift + aoa * 3.1;
    const clampedCl = Math.max(-0.7, Math.min(1.48, baseCl));

    // Ground effect within 10 m above surface (smooth takeoff & flare)
    const aglMeters = Math.max(0, position.y - groundY - AIRCRAFT_GEAR_HEIGHT);
    const groundEffect = Math.max(0, 1 - aglMeters / 10);
    const geLiftScale = 1 + 0.12 * groundEffect;
    const geInducedScale = 1 - 0.34 * groundEffect;

    // Wing damage reduces effective wing area
    let wingLiftScale = 1.0;
    if (state.leftWingClipped && state.rightWingClipped) {
      wingLiftScale = 0.16;
    } else if (state.leftWingClipped || state.rightWingClipped) {
      wingLiftScale = 0.56;
    }

    // Stall envelope: high AoA (> 16.5 deg) or airborne below stall speed
    const stallSpeed = 19.5 - flapFraction * 4.0;
    const criticalAoa = 0.29; // ~16.6 deg
    let stallFactor = 1.0;
    if (!state.onGround && !state.onWater && (Math.abs(aoa) > criticalAoa || airForwardSpeed < stallSpeed)) {
      const speedRatio = airForwardSpeed < stallSpeed ? Math.pow(airForwardSpeed / stallSpeed, 1.5) : 1.0;
      const aoaExcess = Math.max(0, Math.abs(aoa) - criticalAoa);
      const aoaRatio = Math.max(0.3, 1 - aoaExcess * 2.2);
      stallFactor = Math.max(0.24, Math.min(speedRatio, aoaRatio));
      state.stalling = state.aglFeet > 15;
      bodyPitchRate -= 0.35 * (1 - stallFactor) * subDt;
    } else {
      state.stalling = false;
    }

    const dynamicPressure = 0.5 * airDensity * airForwardSpeed * airForwardSpeed * wingArea;
    const liftMag = dynamicPressure * clampedCl * stallFactor * geLiftScale * wingLiftScale;
    liftDir.crossVectors(right, velocity);
    if (airForwardSpeed > 1.5 && liftDir.lengthSq() > 1e-4) {
      liftDir.normalize();
      force.addScaledVector(liftDir, liftMag);
    } else {
      force.addScaledVector(up, liftMag);
    }

    // Parasitic + Induced + Flaps + Gear Drag
    const cd0 = 0.032 + flapFraction * 0.038 + state.gearDeploy * 0.022;
    const cdInduced = 0.052 * clampedCl * clampedCl * geInducedScale;
    const dragMag = 0.5 * airDensity * speed * speed * wingArea * (cd0 + cdInduced);
    if (speed > 0.05) {
      force.addScaledVector(velocity, -dragMag / speed);
    }

    // Continuous side-slip keel & mild vertical airframe damping (reduced yaw keel if vTail lost)
    const keelScale = state.vTailClipped ? 0.32 : 1.0;
    force.addScaledVector(right, -vRight * (state.onGear ? 3400 : 1200 * keelScale));
    force.addScaledVector(up, -vUp * 110);

    // 4. Water Landing & Buoyancy vs. Land Gear Suspension
    const isUprightForGear = up.y > 0.72;
    const gearDeployed = state.gearDeploy >= 0.7;

    let gearContact = false;
    let waterContact = false;

    if (overWater) {
      const contactThresholdY = WATER_LEVEL + (gearDeployed ? 1.25 : 0.78);
      if (position.y <= contactThresholdY) {
        const wasFlyingAboveWater = !state.onWater;
        const impactSpeed = -velocity.y;
        const maxSafeWaterSpeed = gearDeployed ? WATER_SAFE_GEAR_DOWN_MPS : WATER_SAFE_GEAR_UP_MPS;
        euler.setFromQuaternion(quaternion, 'YXZ');

        // Water landings must be softer than land: too hard, steep nose-down, or rolled -> sink!
        if (
          wasFlyingAboveWater &&
          (up.y < 0.78 || euler.x < -0.24 || impactSpeed > maxSafeWaterSpeed)
        ) {
          const fpm = Math.round(Math.max(0, impactSpeed) * MPS_TO_FPM);
          const reason =
            up.y < 0.78
              ? 'UNLEVEL WATER IMPACT'
              : gearDeployed && impactSpeed > WATER_SAFE_GEAR_DOWN_MPS
                ? `GEAR CAUGHT WATER (-${fpm} FPM)`
                : `HARD WATER IMPACT (-${fpm} FPM)`;
          triggerSinking(reason);
          return;
        }

        waterContact = true;
        if (wasFlyingAboveWater && velocity.y < -0.35) {
          pendingEvents.push({
            type: 'waterSplash',
            position: position.clone(),
            velocity: velocity.clone(),
            heavy: false,
          });
          state.lastBounceFpm = Math.round(Math.abs(velocity.y) * MPS_TO_FPM);
          state.bounceLabel = 'WATER LANDING';
          state.bounceTimer = 2.0;
        }

        // Hydrodynamic buoyancy & water damping keep the belly floating/skimming softly
        const waterlineY = WATER_LEVEL + 0.72;
        const draftPen = waterlineY - position.y;
        if (draftPen > 0) {
          const buoyancy = draftPen * 26000 - velocity.y * 9200;
          if (buoyancy > 0) {
            force.y += buoyancy;
          }
        }

        // Gentle roll leveling & planing pitch trim on water
        euler.z *= Math.exp(-5.5 * subDt);
        euler.x = Math.max(-0.04, Math.min(0.18, euler.x));
        if (input.pitch <= 0.05) {
          euler.x += (0.03 - euler.x) * (1 - Math.exp(-2.5 * subDt));
        }
        quaternion.setFromEuler(euler);
      }
    } else if (isUprightForGear && gearDeployed) {
      const unloadedContactY = groundY + AIRCRAFT_GEAR_HEIGHT + GEAR_STATIC_SAG;
      const penetration = unloadedContactY - position.y;
      const wasAirborne = !state.onGround;

      if (penetration > 0) {
        const impactSpeed = -velocity.y;
        if (wasAirborne && impactSpeed > HARD_CRASH_MPS) {
          const fpm = Math.round(impactSpeed * MPS_TO_FPM);
          triggerCrash(`HARD LANDING (-${fpm} FPM)`);
          return;
        }

        if (wasAirborne && impactSpeed > BOUNCE_THRESHOLD_MPS) {
          const excess = impactSpeed - 1.85;
          velocity.y = Math.min(7.5, excess * 0.52 + 1.1);
          position.y = unloadedContactY + 0.03;
          bodyPitchRate = Math.min(0.28, bodyPitchRate + impactSpeed * 0.045);

          state.lastBounceFpm = Math.round(impactSpeed * MPS_TO_FPM);
          state.bounceLabel = 'BOUNCE';
          state.bounceTimer = 2.0;
        } else if (velocity.y < 1.8) {
          const springForce = penetration * GEAR_SPRING_K - velocity.y * GEAR_DAMPER_C;
          if (springForce > 0) {
            force.y += springForce;
          }
          gearContact = true;
        }
      }
    }

    // 5. Integrate Velocity & Position
    velocity.addScaledVector(force, subDt / mass);
    position.addScaledVector(velocity, subDt);

    // Clamp gear bottom travel only when gear is deployed and upright on land
    if (isUprightForGear && gearDeployed && !overWater) {
      const postGroundY = getSurfaceHeight(position.x, position.z);
      const minBottomY = postGroundY + AIRCRAFT_GEAR_HEIGHT + GEAR_STATIC_SAG - GEAR_MAX_TRAVEL;
      if (position.y < minBottomY) {
        position.y = minBottomY;
        if (velocity.y < 0) velocity.y = 0;
      }
    }

    // 6. Wing Clipping, Tail Fin Collisions & Main Body Crash Detection
    checkWingStrikes(speed);
    if (checkTailFinCollisions(speed)) {
      return;
    }
    if (checkBodyCrash(gearDeployed, isUprightForGear)) {
      return;
    }

    state.onGear = gearContact && gearDeployed && isUprightForGear && !overWater;
    state.onWater = waterContact && overWater;
    state.onGround = state.onGear;

    // 7. Rolling resistance on land / hydrodynamic drag & wake spray on water
    if (state.onGear) {
      const surfaceFriction = state.onPaved ? 0.016 : 0.075;
      const brakeFriction = input.brakes ? 0.38 : 0;
      const totalFriction = surfaceFriction + brakeFriction;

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
    } else if (state.onWater) {
      const horizSpeed = Math.hypot(velocity.x, velocity.z);
      if (horizSpeed > 0.05) {
        const waterDragAccel = (gearDeployed ? 0.72 : 0.22) * gravity + 0.008 * horizSpeed * horizSpeed;
        const decel = Math.min(horizSpeed, waterDragAccel * subDt);
        const scale = (horizSpeed - decel) / horizSpeed;
        velocity.x *= scale;
        velocity.z *= scale;

        if (horizSpeed > 5.5) {
          waterSprayAccum += subDt;
          if (waterSprayAccum >= 0.08) {
            waterSprayAccum = 0;
            pendingEvents.push({
              type: 'waterSpray',
              position: position.clone(),
              velocity: velocity.clone(),
            });
          }
        }
      } else {
        velocity.x = 0;
        velocity.z = 0;
      }
    }
  }

  return {
    state,
    reset,
    drainEvents() {
      if (pendingEvents.length === 0) return [];
      return pendingEvents.splice(0, pendingEvents.length);
    },
    toggleEngine() {
      if (state.crashed || state.sinking) return false;
      state.engineOn = !state.engineOn;
      return state.engineOn;
    },
    cycleFlaps() {
      if (state.crashed || state.sinking) return state.targetFlapAngle;
      state.flapIndex = (state.flapIndex + 1) % FLAP_STEPS.length;
      state.targetFlapAngle = FLAP_STEPS[state.flapIndex];
      return state.targetFlapAngle;
    },
    toggleGear() {
      if (state.crashed || state.sinking) return state.gearDown;
      // Weight-on-wheels squat switch blocks retracting gear while on solid ground
      if (state.onGround && state.gearDown) {
        state.gearBlockedTimer = 1.4;
        return state.gearDown;
      }
      state.gearDown = !state.gearDown;
      return state.gearDown;
    },
    step(dt, input) {
      if (state.crashed) {
        state.rpm = 0;
        state.airspeedKnots = 0;
        state.verticalSpeedFpm = 0;
        state.pitchInput = 0;
        state.rollInput = 0;
        state.rudderInput = 0;
        return;
      }

      if (state.sinking) {
        state.rpm *= Math.exp(-3.0 * dt);
        state.pitchInput = 0;
        state.rollInput = 0;
        state.rudderInput = 0;
        const subSteps = Math.max(1, Math.ceil(dt / 0.01));
        const subDt = dt / subSteps;
        for (let i = 0; i < subSteps; i += 1) {
          stepSinking(subDt);
        }
        euler.setFromQuaternion(quaternion, 'YXZ');
        state.airspeedKnots = Math.round(velocity.length() * MPS_TO_KNOTS);
        state.altitudeFeet = Math.round((position.y - AIRCRAFT_GEAR_HEIGHT) * METERS_TO_FEET);
        state.aglFeet = 0;
        state.verticalSpeedFpm = Math.round(velocity.y * MPS_TO_FPM);
        state.pitchDeg = THREE.MathUtils.radToDeg(euler.x);
        state.rollDeg = THREE.MathUtils.radToDeg(euler.z);
        return;
      }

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

      // 2. Fixed-cap physics substeps for smooth suspension, water & crash detection
      const subSteps = Math.max(1, Math.ceil(dt / 0.01));
      const subDt = dt / subSteps;
      for (let i = 0; i < subSteps; i += 1) {
        stepSub(subDt, input);
        if (state.crashed || state.sinking) break;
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

      const surfaceY = getSurfaceHeight(position.x, position.z);
      const gearClearance = state.gearDeploy >= 0.7 ? AIRCRAFT_GEAR_HEIGHT : 0.54;
      const speed = velocity.length();

      state.airspeedKnots = Math.round(speed * MPS_TO_KNOTS);
      state.altitudeFeet = Math.round((position.y - AIRCRAFT_GEAR_HEIGHT) * METERS_TO_FEET);
      state.aglFeet = Math.max(0, Math.round((position.y - surfaceY - gearClearance) * METERS_TO_FEET));
      state.verticalSpeedFpm = Math.round(velocity.y * MPS_TO_FPM);
      state.headingDeg = Math.round(hdg);
      state.pitchDeg = THREE.MathUtils.radToDeg(euler.x);
      state.rollDeg = THREE.MathUtils.radToDeg(euler.z);

      const distToRwyMeters = Math.hypot(position.x - RUNWAY.centerX, position.z - RUNWAY.centerZ);
      state.runwayDistanceNm = distToRwyMeters / 1852;
    },
  };
}
