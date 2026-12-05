import * as THREE from 'three';
import { AIRCRAFT_GEAR_HEIGHT } from './aircraft.js';
import { getTerrainHeight, isOnPavedSurface, RUNWAY } from './world.js';

const FLAP_STEPS = [0, 15, 35];
const MPS_TO_KNOTS = 1.94384;
const METERS_TO_FEET = 3.28084;
const MPS_TO_FPM = 196.85;

export function createFlightPhysics() {
  const mass = 1050; // kg (Cessna-class light single)
  const gravity = 9.81;
  const maxThrust = 6200; // N
  const wingArea = 16.2; // m^2
  const airDensity = 1.225;

  const position = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Reusable math temporaries
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const force = new THREE.Vector3();
  const qTemp = new THREE.Quaternion();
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
    onGround: true,
    onPaved: true,
    stalling: false,
    brakes: false,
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
    quaternion.identity(); // Facing -Z (Heading 360 / North)

    state.engineOn = false;
    state.throttle = 0;
    state.rpm = 0;
    state.flapIndex = 0;
    state.targetFlapAngle = 0;
    state.flapAngle = 0;
    state.gearDown = true;
    state.gearDeploy = 1;
    state.onGround = true;
    state.onPaved = true;
    state.stalling = false;
    state.brakes = false;
    state.airspeedKnots = 0;
    state.altitudeFeet = 0;
    state.aglFeet = 0;
    state.verticalSpeedFpm = 0;
    state.headingDeg = 360;
    state.pitchDeg = 0;
    state.rollDeg = 0;
  }

  reset();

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
      state.gearDown = !state.gearDown;
      return state.gearDown;
    },
    step(dt, input) {
      // 1. Update throttle, engine RPM, flaps, and landing gear transit
      if (input.throttleDelta !== 0) {
        state.throttle = Math.max(0, Math.min(1, state.throttle + input.throttleDelta * 0.48 * dt));
      }

      const targetRpm = state.engineOn ? 680 + state.throttle * 1920 : 0;
      const rpmRate = state.engineOn ? 3.2 : 1.4;
      state.rpm += (targetRpm - state.rpm) * (1 - Math.exp(-rpmRate * dt));

      state.flapAngle += (state.targetFlapAngle - state.flapAngle) * (1 - Math.exp(-5.0 * dt));

      const targetGear = state.gearDown ? 1 : 0;
      const gearStep = dt * 0.85; // ~1.2s transit
      if (state.gearDeploy < targetGear) {
        state.gearDeploy = Math.min(targetGear, state.gearDeploy + gearStep);
      } else if (state.gearDeploy > targetGear) {
        state.gearDeploy = Math.max(targetGear, state.gearDeploy - gearStep);
      }

      state.pitchInput = input.pitch;
      state.rollInput = input.roll;
      state.rudderInput = input.rudder;
      state.brakes = input.brakes;

      // 2. Basis vectors
      forward.set(0, 0, -1).applyQuaternion(quaternion).normalize();
      right.set(1, 0, 0).applyQuaternion(quaternion).normalize();
      up.set(0, 1, 0).applyQuaternion(quaternion).normalize();

      const speed = velocity.length();
      const forwardSpeed = Math.max(0, velocity.dot(forward));

      // 3. Rotational dynamics
      if (state.onGround) {
        // Ground steering with rudder (A/D) proportional to rolling speed
        const steerSpeedFactor = Math.min(1, speed / 7);
        const yawAngle = input.rudder * 0.95 * steerSpeedFactor * dt;
        if (Math.abs(yawAngle) > 1e-6) {
          qTemp.setFromAxisAngle(axisY, yawAngle);
          quaternion.premultiply(qTemp);
        }

        // Pitch rotation on runway once past rotation speed (~36 KTS)
        const rotateAuthority = Math.max(0, Math.min(1, (forwardSpeed - 14) / 14));
        const pitchRate = input.pitch * 0.72 * rotateAuthority;
        qTemp.setFromAxisAngle(axisX, pitchRate * dt);
        quaternion.multiply(qTemp);

        // Keep wings level and limit ground pitch attitude
        euler.setFromQuaternion(quaternion, 'YXZ');
        euler.z *= Math.exp(-10 * dt);
        euler.x = Math.max(-0.05, Math.min(0.24, euler.x));
        quaternion.setFromEuler(euler);
      } else {
        // Airborne flight control authority scales cleanly with airspeed
        const airAuthority = Math.max(0.18, Math.min(1.1, forwardSpeed / 24));

        // Pitch (mouse Y)
        const pitchRate = input.pitch * 1.15 * airAuthority;
        qTemp.setFromAxisAngle(axisX, pitchRate * dt);
        quaternion.multiply(qTemp);

        // Roll (mouse X)
        const rollRate = input.roll * 1.85 * airAuthority;
        qTemp.setFromAxisAngle(axisZ, rollRate * dt);
        quaternion.multiply(qTemp);

        // Rudder yaw + natural bank-to-turn coordination
        euler.setFromQuaternion(quaternion, 'YXZ');
        const bankTurnYaw = Math.sin(euler.z) * 0.34 * Math.min(1, forwardSpeed / 25);
        const yawRate = input.rudder * 0.75 * airAuthority + bankTurnYaw;
        qTemp.setFromAxisAngle(axisY, yawRate * dt);
        quaternion.premultiply(qTemp);
      }

      quaternion.normalize();

      // Recompute basis after rotation
      forward.set(0, 0, -1).applyQuaternion(quaternion).normalize();
      right.set(1, 0, 0).applyQuaternion(quaternion).normalize();
      up.set(0, 1, 0).applyQuaternion(quaternion).normalize();

      // 4. Forces
      force.set(0, -mass * gravity, 0);

      // Engine thrust along aircraft forward vector
      const thrustMag = state.engineOn ? (state.rpm / 2600) * maxThrust : 0;
      force.addScaledVector(forward, thrustMag);

      // Aerodynamic lift & drag
      const vForward = velocity.dot(forward);
      const vUp = velocity.dot(up);
      const vRight = velocity.dot(right);
      const aoa = vForward > 2 ? -Math.atan2(vUp, vForward) : 0;

      const flapFraction = state.flapAngle / 35;
      const flapLift = flapFraction * 0.44;
      const baseCl = 0.42 + flapLift + aoa * 3.8;
      const clampedCl = Math.max(-0.8, Math.min(1.85, baseCl));

      // Gentle stall envelope below ~39 KTS (lower with flaps deployed)
      const stallSpeed = 20.5 - flapFraction * 4.5;
      let stallFactor = 1.0;
      if (!state.onGround && forwardSpeed < stallSpeed) {
        stallFactor = Math.max(0.2, Math.pow(forwardSpeed / stallSpeed, 1.5));
        state.stalling = state.aglFeet > 15;
        // Slight nose-down stall break
        qTemp.setFromAxisAngle(axisX, -0.35 * (1 - stallFactor) * dt);
        quaternion.multiply(qTemp);
      } else {
        state.stalling = false;
      }

      const dynamicPressure = 0.5 * airDensity * forwardSpeed * forwardSpeed * wingArea;
      const liftMag = dynamicPressure * clampedCl * stallFactor;
      force.addScaledVector(up, liftMag);

      // Parasitic + Induced + Flaps + Gear Drag
      const cd0 = 0.028 + flapFraction * 0.036 + state.gearDeploy * 0.022;
      const cdInduced = 0.048 * clampedCl * clampedCl;
      const dragMag = 0.5 * airDensity * speed * speed * wingArea * (cd0 + cdInduced);
      if (speed > 0.05) {
        force.addScaledVector(velocity, -dragMag / speed);
      }

      // Weathervane / side-slip & vertical damping so velocity aligns cleanly with fuselage
      force.addScaledVector(right, -vRight * (state.onGround ? 3200 : 1150));
      if (!state.onGround) {
        force.addScaledVector(up, -vUp * 420);
      }

      // Integrate velocity & position
      velocity.addScaledVector(force, dt / mass);
      position.addScaledVector(velocity, dt);

      // 5. Terrain & Runway Ground Collision
      const terrainY = getTerrainHeight(position.x, position.z);
      state.onPaved = isOnPavedSurface(position.x, position.z);

      const gearClearance = state.gearDeploy > 0.45 ? AIRCRAFT_GEAR_HEIGHT : 0.58;
      const minY = terrainY + gearClearance;

      if (position.y <= minY + 0.04) {
        position.y = minY;
        if (velocity.y < 0) {
          velocity.y = 0;
        }
        state.onGround = true;

        // Ground rolling resistance, brakes, and off-runway grass friction
        const surfaceFriction = state.onPaved ? 0.016 : 0.075;
        const bellyFriction = state.gearDeploy <= 0.45 ? 0.25 : 0;
        const brakeFriction = input.brakes ? 0.34 : 0;
        const totalFriction = surfaceFriction + bellyFriction + brakeFriction;

        const horizSpeed = Math.hypot(velocity.x, velocity.z);
        if (horizSpeed > 0.01) {
          const decel = Math.min(horizSpeed, totalFriction * gravity * dt * 2.2);
          const scale = (horizSpeed - decel) / horizSpeed;
          velocity.x *= scale;
          velocity.z *= scale;
        } else {
          velocity.x = 0;
          velocity.z = 0;
        }
      } else {
        state.onGround = false;
      }

      // Keep aircraft inside world bounds softly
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

      // 6. Telemetry outputs
      euler.setFromQuaternion(quaternion, 'YXZ');
      let hdg = ((-THREE.MathUtils.radToDeg(euler.y)) % 360 + 360) % 360;
      if (hdg === 0) hdg = 360;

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
