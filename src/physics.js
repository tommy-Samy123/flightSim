import * as THREE from 'three';
import { AIRCRAFT_SPECS } from './aircraftSpecs.js';
import { getTerrainHeight, isOnPavedSurface, RUNWAY } from './world.js';
import { AIRPORT_MAP, airportLocalToWorld, AIRPORTS, PHYSICS_MAX_RANGE } from './worldData.js';

const MPS_TO_KNOTS = 1.94384;
const METERS_TO_FEET = 3.28084;
const MPS_TO_FPM = 196.85;
const WATER_LEVEL = -3.0;
const IDLE_RPM = 680;
const MAX_RPM = 2600;

// Oleo-strut suspension tuning (normalized against 1050 kg baseline)
const BASE_GEAR_SPRING_K = 48000;
const BASE_GEAR_DAMPER_C = 11500;
const GEAR_STATIC_SAG = 0.214;
const GEAR_MAX_TRAVEL = 0.44;

export function createFlightPhysics(initialType = 'cessna') {
  let spec = AIRCRAFT_SPECS[initialType] || AIRCRAFT_SPECS.cessna;
  let spawnAirportId = AIRPORTS[0].id;

  const gravity = 9.81;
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
    aircraftType: spec.id,
    maxHudPitchDeg: spec.maxHudPitchDeg,
    flapSteps: spec.flapSteps,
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
    aoaDeg: 0,
    sideslipDeg: 0,
    gLoad: 1.0,
    vtolInput: 0,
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
    const airport = AIRPORT_MAP[spawnAirportId] || AIRPORTS[0];
    const startLocalZ = airport.length * 0.5 - 45;
    const spawnPos = airportLocalToWorld(airport, 0, startLocalZ);
    const groundY = getTerrainHeight(spawnPos.x, spawnPos.z);
    position.set(spawnPos.x, groundY + spec.gearHeight, spawnPos.z);
    velocity.set(0, 0, 0);
    angVel.set(0, 0, 0);
    quaternion.setFromAxisAngle(axisY, -THREE.MathUtils.degToRad(airport.headingDeg));

    bodyPitchRate = 0;
    bodyRollRate = 0;
    bodyYawRate = 0;
    waterSprayAccum = 0;
    pendingEvents.length = 0;

    state.aircraftType = spec.id;
    state.maxHudPitchDeg = spec.maxHudPitchDeg;
    state.flapSteps = spec.flapSteps;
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
    state.altitudeFeet = Math.round(groundY * METERS_TO_FEET);
    state.aglFeet = 0;
    state.verticalSpeedFpm = 0;
    const hdgNorm = ((airport.headingDeg % 360) + 360) % 360;
    state.headingDeg = hdgNorm === 0 ? 360 : Math.round(hdgNorm);
    state.pitchDeg = 0;
    state.rollDeg = 0;
    state.aoaDeg = 0;
    state.sideslipDeg = 0;
    state.gLoad = 1.0;
    state.vtolInput = 0;
    state.runwayDistanceNm = Math.hypot(position.x - airport.centerX, position.z - airport.centerZ) / 1852;
  }

  reset();

  function checkWingStrikes(speed) {
    const sides = [
      { side: -1, clippedKey: 'leftWingClipped', probes: spec.leftWingProbes, label: 'LEFT WING CLIPPED' },
      { side: 1, clippedKey: 'rightWingClipped', probes: spec.rightWingProbes, label: 'RIGHT WING CLIPPED' },
    ];

    for (const s of sides) {
      if (state[s.clippedKey]) continue;

      for (let i = 0; i < s.probes.length; i += 1) {
        pWorld.copy(s.probes[i]).applyQuaternion(quaternion).add(position);
        const surfY = getSurfaceHeight(pWorld.x, pWorld.z);
        if (surfY - pWorld.y > 0.01) {
          state[s.clippedKey] = true;
          pendingEvents.push({ type: 'wingClip', side: s.side });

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
    const hTailSides = [
      { side: -1, part: 'leftHStab', clippedKey: 'leftTailClipped', probes: spec.leftHTailProbes, label: 'LEFT TAIL FIN CLIPPED' },
      { side: 1, part: 'rightHStab', clippedKey: 'rightTailClipped', probes: spec.rightHTailProbes, label: 'RIGHT TAIL FIN CLIPPED' },
    ];

    for (const t of hTailSides) {
      if (state[t.clippedKey]) continue;
      for (let i = 0; i < t.probes.length; i += 1) {
        pWorld.copy(t.probes[i]).applyQuaternion(quaternion).add(position);
        const surfY = getSurfaceHeight(pWorld.x, pWorld.z);
        if (surfY - pWorld.y > 0.01) {
          state[t.clippedKey] = true;
          pendingEvents.push({ type: 'tailClip', part: t.part });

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

    if (!state.vTailClipped) {
      for (let i = 0; i < spec.vTailProbes.length; i += 1) {
        pWorld.copy(spec.vTailProbes[i]).applyQuaternion(quaternion).add(position);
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

    if (spec.ventralTailProbe) {
      pWorld.copy(spec.ventralTailProbe).applyQuaternion(quaternion).add(position);
      const tailTerrainY = getTerrainHeight(pWorld.x, pWorld.z);
      if (tailTerrainY >= WATER_LEVEL) {
        const tailPen = tailTerrainY - pWorld.y;
        if (tailPen > 0.01 && up.y > 0.65) {
          if (-velocity.y >= 4.5) {
            triggerCrash('SEVERE TAIL STRIKE');
            return true;
          }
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
    }

    return false;
  }

  function checkBodyCrash(gearDeployed, isUprightForGear) {
    for (let i = 0; i < spec.bodyCrashProbes.length; i += 1) {
      const pt = spec.bodyCrashProbes[i];
      pWorld.copy(pt.local).applyQuaternion(quaternion).add(position);
      const terrainY = getTerrainHeight(pWorld.x, pWorld.z);
      if (terrainY < WATER_LEVEL) {
        continue;
      }
      if (terrainY - pWorld.y > 0.015) {
        if (pt.isBelly && !gearDeployed) {
          triggerCrash(spec.hasFloats ? 'PONTOON LANDING · GEAR UP' : 'BELLY IMPACT · GEAR UP');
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

    velocity.x *= Math.exp(-2.8 * subDt);
    velocity.z *= Math.exp(-2.8 * subDt);
    const sinkRate = position.y > targetRestY ? -1.05 : 0;
    velocity.y += (sinkRate - velocity.y) * (1 - Math.exp(-2.4 * subDt));
    position.addScaledVector(velocity, subDt);

    if (position.y < targetRestY) {
      position.y = targetRestY;
      velocity.set(0, 0, 0);
    }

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

    forward.set(0, 0, -1).applyQuaternion(quaternion).normalize();
    right.set(1, 0, 0).applyQuaternion(quaternion).normalize();
    up.set(0, 1, 0).applyQuaternion(quaternion).normalize();

    const speed = velocity.length();
    const forwardSpeed = Math.max(0, velocity.dot(forward));
    const terrainY = getTerrainHeight(position.x, position.z);
    const groundY = Math.max(terrainY, WATER_LEVEL);
    const overWater = terrainY < WATER_LEVEL;
    state.onPaved = !overWater && isOnPavedSurface(position.x, position.z);

    // 1. Rotational Dynamics
    const rateResponse = 1 - Math.exp(-spec.rateResponsiveness * subDt);
    const yawResponse = 1 - Math.exp(-6.5 * subDt);

    let tailPitchScale = 1.0;
    if (state.leftTailClipped && state.rightTailClipped) {
      tailPitchScale = 0.24;
    } else if (state.leftTailClipped || state.rightTailClipped) {
      tailPitchScale = 0.58;
    }
    const vTailScale = state.vTailClipped ? 0.12 : 1.0;

    if (state.onGear) {
      const steerSpeedFactor = Math.min(1, speed / 7.5);
      const targetSteerYaw = input.rudder * spec.steerRateMax * steerSpeedFactor;
      bodyYawRate += (targetSteerYaw - bodyYawRate) * yawResponse;
      if (Math.abs(bodyYawRate) > 1e-5) {
        qTemp.setFromAxisAngle(axisY, bodyYawRate * subDt);
        quaternion.premultiply(qTemp);
      }

      euler.setFromQuaternion(quaternion, 'YXZ');
      const rotateAuthority = Math.max(0, Math.min(1, (forwardSpeed - 10.5) / 13.5));
      const noseRestoring = input.pitch <= 0.05 ? -euler.x * 2.2 : 0;
      const targetPitch = input.pitch * spec.pitchRateMax * rotateAuthority * tailPitchScale + noseRestoring;
      bodyPitchRate += (targetPitch - bodyPitchRate) * rateResponse;
      qTemp.setFromAxisAngle(axisX, bodyPitchRate * subDt);
      quaternion.multiply(qTemp);

      bodyRollRate *= Math.exp(-12 * subDt);
      euler.setFromQuaternion(quaternion, 'YXZ');
      euler.z *= Math.exp(-8.5 * subDt);
      euler.x = Math.max(-0.045, Math.min(0.2, euler.x));
      quaternion.setFromEuler(euler);
    } else {
      const baseAirAuth = Math.min(1.0, Math.max(0.06, (forwardSpeed - 3.5) / 30));
      const airAuthority = spec.vtolEnabled && state.engineOn ? Math.max(0.68, baseAirAuth) : baseAirAuth;
      const vRightPre = velocity.dot(right);
      const beta = forwardSpeed > 6 ? Math.atan2(vRightPre, forwardSpeed) : 0;

      // G-aware pitch limit at high speeds prevents overshooting into sideways stall skids
      let effectivePitchMax = spec.pitchRateMax;
      if (spec.turnGCap && forwardSpeed > 45) {
        const maxTurnOmega = (spec.turnGCap * gravity) / forwardSpeed;
        effectivePitchMax = Math.min(spec.pitchRateMax, Math.max(0.24, maxTurnOmega));
      }

      let wingClipRollBias = 0;
      if (state.leftWingClipped && !state.rightWingClipped) {
        wingClipRollBias = -0.82 * airAuthority;
      } else if (state.rightWingClipped && !state.leftWingClipped) {
        wingClipRollBias = 0.82 * airAuthority;
      }

      const tailPitchBias =
        state.leftTailClipped || state.rightTailClipped ? -0.14 * (1 - tailPitchScale) * airAuthority : 0;

      let dihedralRoll = 0;
      if (!spec.allowAerobatics && Math.abs(input.roll) < 0.04 && up.y > 0.5 && Math.abs(right.y) < 0.61) {
        euler.setFromQuaternion(quaternion, 'YXZ');
        dihedralRoll = euler.z * 0.14 * airAuthority;
      }

      const weathercockYaw = -beta * (spec.weathercockGain ?? 1.1) * airAuthority * vTailScale;
      const targetPitch = input.pitch * effectivePitchMax * airAuthority * tailPitchScale + tailPitchBias;
      const targetRoll = input.roll * spec.rollRateMax * airAuthority + wingClipRollBias + dihedralRoll;
      const targetYaw = input.rudder * spec.yawRateMax * airAuthority * vTailScale + weathercockYaw;

      bodyPitchRate += (targetPitch - bodyPitchRate) * rateResponse;
      bodyRollRate += (targetRoll - bodyRollRate) * rateResponse;
      bodyYawRate += (targetYaw - bodyYawRate) * yawResponse;

      qTemp.setFromAxisAngle(axisX, bodyPitchRate * subDt);
      quaternion.multiply(qTemp);
      qTemp.setFromAxisAngle(axisZ, bodyRollRate * subDt);
      quaternion.multiply(qTemp);
      qTemp.setFromAxisAngle(axisY, bodyYawRate * subDt);
      quaternion.multiply(qTemp);

      // Coordinated bank-turn yaw using basis vectors (gimbal-lock-free during 90° vertical loops)
      const bankTurnYaw =
        right.y * 0.22 * vTailScale * Math.max(0, up.y) * Math.min(1, forwardSpeed / 26);
      if (Math.abs(bankTurnYaw) > 1e-5) {
        qTemp.setFromAxisAngle(axisY, bankTurnYaw * subDt);
        quaternion.premultiply(qTemp);
      }
    }

    const angSpeed = angVel.length();
    if (angSpeed > 1e-5) {
      angAxis.copy(angVel).divideScalar(angSpeed);
      qTemp.setFromAxisAngle(angAxis, angSpeed * subDt);
      quaternion.premultiply(qTemp);
    }
    angVel.multiplyScalar(Math.exp(-5.0 * subDt));
    quaternion.normalize();

    forward.set(0, 0, -1).applyQuaternion(quaternion).normalize();
    right.set(1, 0, 0).applyQuaternion(quaternion).normalize();
    up.set(0, 1, 0).applyQuaternion(quaternion).normalize();

    // 2. Forces: Gravity + Thrust (0 N at idle RPM so plane never creeps/accelerates at 0% throttle!)
    force.set(0, -spec.mass * gravity, 0);

    const vForward = velocity.dot(forward);
    const vUp = velocity.dot(up);
    const vRight = velocity.dot(right);
    const airForwardSpeed = Math.max(0, vForward);

    const effectiveThrottle = state.engineOn
      ? Math.max(0, (state.rpm - IDLE_RPM) / (MAX_RPM - IDLE_RPM))
      : 0;
    const minThrustFactor = spec.minThrustFactor ?? 0.36;
    const thrustFalloff = Math.max(minThrustFactor, 1 - airForwardSpeed / spec.thrustSpeedLimit);
    const thrustMag = effectiveThrottle * spec.maxStaticThrust * thrustFalloff;
    force.addScaledVector(forward, thrustMag);

    // 2b. VTOL Bottom & Side Air Thrusters (Q = +Up, E = -Up / Controlled Descent, Auto-Hover at low speed)
    if (spec.vtolEnabled && state.engineOn) {
      const vtol = input.vtol || 0;
      const weight = spec.mass * gravity;
      let vtolThrust = 0;

      if (vtol > 0) {
        const targetVUp = 14.0;
        vtolThrust = Math.max(0, Math.min(weight * 2.35, weight + (targetVUp - vUp) * 2600));
        if (state.onGear && vUp < 1.9) {
          velocity.addScaledVector(up, 1.9 - vUp);
        }
      } else if (vtol < 0) {
        if (!state.onGround && !state.onWater) {
          if (up.y > 0.35) {
            const aglFeet = Math.max(0, (position.y - groundY - spec.gearHeight) * METERS_TO_FEET);
            const flareBlend = Math.min(1, Math.max(0, (aglFeet - 2) / 10));
            const targetVUp = -1.1 - 3.1 * flareBlend;
            vtolThrust = Math.max(0, Math.min(weight * 2.0, weight * up.y + (targetVUp - vUp) * 2600));
          } else {
            // Sideways or inverted: fire opposite thrusters along -up
            vtolThrust = -Math.max(0, Math.min(weight * 1.6, weight * 1.35 + (-14.0 - vUp) * 1800));
          }
        }
      } else if (!state.onGround && !state.onWater && airForwardSpeed < 28 && up.y > 0.6) {
        const hoverBlend = Math.max(0, 1 - airForwardSpeed / 28);
        vtolThrust = Math.max(0, Math.min(weight * 1.6, (weight - vUp * 2400) * hoverBlend));
      }

      force.addScaledVector(up, vtolThrust);
    }

    // 3. Aerodynamic Lift, Ground Effect & Drag
    const aoa = airForwardSpeed > 2 ? -Math.atan2(vUp, airForwardSpeed) : 0;

    const maxFlap = spec.flapSteps[spec.flapSteps.length - 1] || 35;
    const flapFraction = state.flapAngle / maxFlap;
    const flapLift = flapFraction * spec.flapLiftGain;
    const baseCl = spec.baseCl + flapLift + aoa * spec.clSlope;
    const clampedCl = Math.max(spec.minCl, Math.min(spec.maxCl, baseCl));

    const aglMeters = Math.max(0, position.y - groundY - spec.gearHeight);
    const groundEffect = Math.max(0, 1 - aglMeters / 10);
    const geLiftScale = 1 + 0.12 * groundEffect;
    const geInducedScale = 1 - 0.34 * groundEffect;

    let wingLiftScale = 1.0;
    if (state.leftWingClipped && state.rightWingClipped) {
      wingLiftScale = 0.16;
    } else if (state.leftWingClipped || state.rightWingClipped) {
      wingLiftScale = 0.56;
    }

    const stallSpeed = spec.stallSpeedBase - flapFraction * 4.5;
    let stallFactor = 1.0;
    if (!state.onGround && !state.onWater && (Math.abs(aoa) > spec.criticalAoa || airForwardSpeed < stallSpeed)) {
      const speedRatio = airForwardSpeed < stallSpeed ? Math.pow(airForwardSpeed / stallSpeed, 1.5) : 1.0;
      const aoaExcess = Math.max(0, Math.abs(aoa) - spec.criticalAoa);
      const aoaRatio = Math.max(0.3, 1 - aoaExcess * 2.2);
      stallFactor = Math.max(0.24, Math.min(speedRatio, aoaRatio));
      state.stalling = !spec.allowAerobatics && !spec.vtolEnabled && state.aglFeet > 15;
      if (!spec.allowAerobatics) {
        bodyPitchRate -= 0.35 * (1 - stallFactor) * subDt;
      }
    } else {
      state.stalling = false;
    }

    const dynamicPressure = 0.5 * airDensity * airForwardSpeed * airForwardSpeed * spec.wingArea;
    const liftMag = dynamicPressure * clampedCl * stallFactor * geLiftScale * wingLiftScale;
    liftDir.crossVectors(right, velocity);
    if (airForwardSpeed > 1.5 && liftDir.lengthSq() > 1e-4) {
      liftDir.normalize();
      force.addScaledVector(liftDir, liftMag);
    } else {
      force.addScaledVector(up, liftMag);
    }

    const baseCd0 = spec.baseCd0 ?? 0.03;
    const cd0 = baseCd0 + flapFraction * spec.flapDragGain + (spec.hasFloats ? 0.008 : 0) + state.gearDeploy * 0.022;
    const cdInduced = 0.05 * clampedCl * clampedCl * geInducedScale;
    const dragMag = 0.5 * airDensity * speed * speed * spec.wingArea * (cd0 + cdInduced);
    if (speed > 0.05) {
      force.addScaledVector(velocity, -dragMag / speed);
    }

    const keelScale = state.vTailClipped ? 0.32 : 1.0;
    const airborneKeel = spec.mass * (0.55 + 0.016 * airForwardSpeed) * keelScale;
    force.addScaledVector(right, -vRight * (state.onGear ? 3400 : airborneKeel));
    force.addScaledVector(up, -vUp * 110);

    state.aoaDeg = THREE.MathUtils.radToDeg(aoa);
    state.sideslipDeg = airForwardSpeed > 3 ? THREE.MathUtils.radToDeg(Math.atan2(vRight, airForwardSpeed)) : 0;
    state.gLoad = state.onGear ? 1.0 : Math.max(-6, Math.min(14, liftMag / (spec.mass * gravity)));

    // 4. Water Landing & Buoyancy vs. Land Gear Suspension
    const massRatio = spec.mass / 1050;
    const gearSpringK = BASE_GEAR_SPRING_K * massRatio;
    const gearDamperC = BASE_GEAR_DAMPER_C * massRatio;

    const isUprightForGear = up.y > 0.72;
    const gearDeployed = state.gearDeploy >= 0.7;

    let gearContact = false;
    let waterContact = false;

    if (overWater) {
      const contactThresholdY =
        WATER_LEVEL + (gearDeployed ? spec.waterContactThresholdDown : spec.waterContactThresholdUp);
      if (position.y <= contactThresholdY) {
        const wasFlyingAboveWater = !state.onWater;
        const impactSpeed = -velocity.y;
        const maxSafeWaterSpeed = spec.waterSafeGearUpMps;
        euler.setFromQuaternion(quaternion, 'YXZ');

        if (
          wasFlyingAboveWater &&
          (up.y < spec.waterSafeUpY ||
            euler.x < spec.waterSafeMinPitchRad ||
            impactSpeed > maxSafeWaterSpeed)
        ) {
          const fpm = Math.round(Math.max(0, impactSpeed) * MPS_TO_FPM);
          const reason =
            up.y < spec.waterSafeUpY
              ? 'UNLEVEL WATER IMPACT'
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
          state.bounceLabel = spec.hasFloats ? 'FLOAT LANDING' : 'WATER LANDING';
          state.bounceTimer = 2.0;
        }

        const waterlineY = WATER_LEVEL + spec.waterlineHeight;
        const draftPen = waterlineY - position.y;
        if (draftPen > 0) {
          const buoyancy = draftPen * (26000 * massRatio) - velocity.y * (9200 * massRatio);
          if (buoyancy > 0) {
            force.y += buoyancy;
          }
        }

        // Rudder water-rudder steering for seaplane / floatplane
        if (spec.hasFloats && Math.abs(input.rudder) > 0.02) {
          const waterYaw = input.rudder * 0.45 * Math.min(1, speed / 6);
          qTemp.setFromAxisAngle(axisY, waterYaw * subDt);
          quaternion.premultiply(qTemp);
        }

        euler.setFromQuaternion(quaternion, 'YXZ');
        euler.z *= Math.exp(-5.5 * subDt);
        euler.x = Math.max(-0.04, Math.min(0.2, euler.x));
        if (input.pitch <= 0.05) {
          euler.x += (0.03 - euler.x) * (1 - Math.exp(-2.5 * subDt));
        } else if (spec.hasFloats && forwardSpeed > 14) {
          // Allow floatplane to pitch up slightly for water takeoff rotation
          const waterRot = Math.min(1, (forwardSpeed - 14) / 12);
          euler.x = Math.min(0.18, euler.x + input.pitch * 0.25 * waterRot * subDt);
        }
        quaternion.setFromEuler(euler);
      }
    } else if (isUprightForGear && gearDeployed) {
      const unloadedContactY = groundY + spec.gearHeight + GEAR_STATIC_SAG;
      const penetration = unloadedContactY - position.y;
      const wasAirborne = !state.onGround;

      if (penetration > 0) {
        const impactSpeed = -velocity.y;
        if (wasAirborne && impactSpeed > spec.landHardCrashMps) {
          const fpm = Math.round(impactSpeed * MPS_TO_FPM);
          triggerCrash(`HARD LANDING (-${fpm} FPM)`);
          return;
        }

        const vtolSoftTouch = spec.vtolEnabled && airForwardSpeed < 25 && (input.vtol || 0) <= 0;
        if (wasAirborne && impactSpeed > spec.landBounceMps && !vtolSoftTouch) {
          const excess = impactSpeed - 1.85;
          velocity.y = Math.min(7.5, excess * 0.52 + 1.1);
          position.y = unloadedContactY + 0.03;
          bodyPitchRate = Math.min(0.28, bodyPitchRate + impactSpeed * 0.045);

          state.lastBounceFpm = Math.round(impactSpeed * MPS_TO_FPM);
          state.bounceLabel = 'BOUNCE';
          state.bounceTimer = 2.0;
        } else if (velocity.y < 1.8) {
          const springForce = penetration * gearSpringK - velocity.y * gearDamperC;
          if (springForce > 0) {
            force.y += springForce;
          }
          gearContact = true;
        }
      }
    }

    // 5. Integrate Velocity & Position
    velocity.addScaledVector(force, subDt / spec.mass);
    position.addScaledVector(velocity, subDt);

    if (isUprightForGear && gearDeployed && !overWater) {
      const postGroundY = getSurfaceHeight(position.x, position.z);
      const minBottomY = postGroundY + spec.gearHeight + GEAR_STATIC_SAG - GEAR_MAX_TRAVEL;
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
      if (horizSpeed > 0.05 || effectiveThrottle > 0.01) {
        const baseWaterDrag = gearDeployed ? spec.waterDragGearDown : spec.waterDragGearUp;
        const quadDrag = spec.hasFloats && !gearDeployed ? 0.0025 : 0.008;
        const waterDragAccel = baseWaterDrag * gravity + quadDrag * horizSpeed * horizSpeed;
        const decel = Math.min(horizSpeed, waterDragAccel * subDt);
        if (horizSpeed > 1e-4) {
          const scale = (horizSpeed - decel) / horizSpeed;
          velocity.x *= scale;
          velocity.z *= scale;
        }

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
    getSpec: () => spec,
    getSpawnAirportId: () => spawnAirportId,
    setSpawnAirport(airportId) {
      spawnAirportId = AIRPORT_MAP[airportId] ? airportId : AIRPORTS[0].id;
      reset();
      return spawnAirportId;
    },
    setAircraftType(type) {
      spec = AIRCRAFT_SPECS[type] || AIRCRAFT_SPECS.cessna;
      reset();
      return spec;
    },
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
      state.flapIndex = (state.flapIndex + 1) % spec.flapSteps.length;
      state.targetFlapAngle = spec.flapSteps[state.flapIndex];
      return state.targetFlapAngle;
    },
    toggleGear() {
      if (state.crashed || state.sinking) return state.gearDown;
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
        state.altitudeFeet = Math.round((position.y - spec.gearHeight) * METERS_TO_FEET);
        state.aglFeet = 0;
        state.verticalSpeedFpm = Math.round(velocity.y * MPS_TO_FPM);
        state.pitchDeg = THREE.MathUtils.radToDeg(euler.x);
        state.rollDeg = THREE.MathUtils.radToDeg(euler.z);
        return;
      }

      if (spec.vtolEnabled && !state.engineOn && (input.throttleDelta > 0 || (input.vtol || 0) > 0)) {
        state.engineOn = true;
      }

      if (input.throttleDelta !== 0) {
        state.throttle = Math.max(0, Math.min(1, state.throttle + input.throttleDelta * 0.48 * dt));
      }

      const targetRpm = state.engineOn ? IDLE_RPM + state.throttle * (MAX_RPM - IDLE_RPM) : 0;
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
      state.vtolInput = input.vtol || 0;
      state.brakes = input.brakes;

      const subSteps = Math.max(1, Math.ceil(dt / 0.01));
      const subDt = dt / subSteps;
      for (let i = 0; i < subSteps; i += 1) {
        stepSub(subDt, input);
        if (state.crashed || state.sinking) break;
      }

      // Gentle airspace boundary: wrap across outer perimeter without killing high-speed flight
      const maxRange = PHYSICS_MAX_RANGE;
      const centerZ = RUNWAY.centerZ;
      if (position.x > maxRange) {
        position.x -= maxRange * 2;
      } else if (position.x < -maxRange) {
        position.x += maxRange * 2;
      }
      if (position.z > centerZ + maxRange) {
        position.z -= maxRange * 2;
      } else if (position.z < centerZ - maxRange) {
        position.z += maxRange * 2;
      }

      euler.setFromQuaternion(quaternion, 'YXZ');
      let hdg = ((-THREE.MathUtils.radToDeg(euler.y)) % 360 + 360) % 360;
      if (hdg === 0) hdg = 360;

      const surfaceY = getSurfaceHeight(position.x, position.z);
      const gearClearance = state.gearDeploy >= 0.7 ? spec.gearHeight : spec.bellyClearance;
      const speed = velocity.length();

      state.airspeedKnots = Math.round(speed * MPS_TO_KNOTS);
      state.altitudeFeet = Math.round((position.y - spec.gearHeight) * METERS_TO_FEET);
      state.aglFeet = Math.max(0, Math.round((position.y - surfaceY - gearClearance) * METERS_TO_FEET));
      state.verticalSpeedFpm = Math.round(velocity.y * MPS_TO_FPM);
      state.headingDeg = Math.round(hdg);
      state.pitchDeg = THREE.MathUtils.radToDeg(euler.x);
      state.rollDeg = THREE.MathUtils.radToDeg(euler.z);

      const spawnAirport = AIRPORT_MAP[spawnAirportId] || AIRPORTS[0];
      const distToRwyMeters = Math.hypot(position.x - spawnAirport.centerX, position.z - spawnAirport.centerZ);
      state.runwayDistanceNm = distToRwyMeters / 1852;
    },
  };
}
