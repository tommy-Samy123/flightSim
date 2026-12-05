import * as THREE from 'three';

export const AIRCRAFT_ORDER = ['cessna', 'seaplane', 'jet', 'roadster'];

export const AIRCRAFT_SPECS = {
  cessna: {
    id: 'cessna',
    name: 'SkyTrainer 172',
    role: 'General Aviation Trainer',
    badge: 'PROP · LAND',
    description: 'Balanced high-wing trainer with predictable stall recovery and forgiving tricycle landing gear.',
    stats: { speed: 42, mobility: 45, water: 30, flaps: 55 },
    mass: 1050,
    maxStaticThrust: 3950,
    thrustSpeedLimit: 105,
    wingArea: 16.2,
    flapSteps: [0, 15, 35],
    flapLiftGain: 0.36,
    flapDragGain: 0.038,
    baseCl: 0.25,
    clSlope: 3.1,
    minCl: -0.7,
    maxCl: 1.48,
    criticalAoa: 0.29, // ~16.6 deg
    stallSpeedBase: 19.5,
    pitchRateMax: 0.44,
    rollRateMax: 0.88,
    yawRateMax: 0.36,
    steerRateMax: 0.56,
    weathercockGain: 1.1,
    rateResponsiveness: 7.5,
    maxHudPitchDeg: 30,
    gearHeight: 1.28,
    bellyClearance: 0.54,
    hasFloats: false,
    waterlineHeight: 0.72,
    waterContactThresholdUp: 0.78,
    waterContactThresholdDown: 1.25,
    waterSafeGearUpMps: 2.6,     // ~512 FPM
    waterSafeGearDownMps: 1.45,  // ~285 FPM
    waterSafeUpY: 0.78,
    waterSafeMinPitchRad: -0.24,
    waterDragGearUp: 0.22,
    waterDragGearDown: 0.72,
    landBounceMps: 2.15,
    landHardCrashMps: 5.33,
    leftWingProbes: [
      new THREE.Vector3(-3.3, 0.88, -0.15),
      new THREE.Vector3(-5.55, 0.9, -0.15),
    ],
    rightWingProbes: [
      new THREE.Vector3(3.3, 0.88, -0.15),
      new THREE.Vector3(5.55, 0.9, -0.15),
    ],
    leftHTailProbes: [
      new THREE.Vector3(-1.25, 0.28, 5.15),
      new THREE.Vector3(-1.66, 0.28, 5.35),
    ],
    rightHTailProbes: [
      new THREE.Vector3(1.25, 0.28, 5.15),
      new THREE.Vector3(1.66, 0.28, 5.35),
    ],
    vTailProbes: [
      new THREE.Vector3(0, 1.38, 5.25),
      new THREE.Vector3(0, 1.74, 5.2),
    ],
    ventralTailProbe: new THREE.Vector3(0, -0.02, 4.95),
    bodyCrashProbes: [
      { label: 'TOP', local: new THREE.Vector3(0, 0.92, 0.2), isBelly: false },
      { label: 'LEFT SIDE', local: new THREE.Vector3(-0.7, 0.05, 0.1), isBelly: false },
      { label: 'RIGHT SIDE', local: new THREE.Vector3(0.7, 0.05, 0.1), isBelly: false },
      { label: 'NOSE', local: new THREE.Vector3(0, -0.1, -2.92), isBelly: false },
      { label: 'BELLY', local: new THREE.Vector3(0, -0.54, -1.2), isBelly: true },
      { label: 'BELLY', local: new THREE.Vector3(0, -0.54, 0.8), isBelly: true },
    ],
  },

  seaplane: {
    id: 'seaplane',
    name: 'AquaSkimmer Amphibian',
    role: 'Amphibious Bush Floatplane',
    badge: 'FLOATS · WATER',
    description: 'Twin-pontoon seaplane with retractable amphibious wheels. High water-landing tolerance and smooth hydroplaning.',
    stats: { speed: 46, mobility: 42, water: 95, flaps: 55 },
    mass: 1220,
    maxStaticThrust: 4800,
    thrustSpeedLimit: 112,
    wingArea: 18.0,
    flapSteps: [0, 15, 35],
    flapLiftGain: 0.38,
    flapDragGain: 0.036,
    baseCl: 0.27,
    clSlope: 3.15,
    minCl: -0.7,
    maxCl: 1.54,
    criticalAoa: 0.3,
    stallSpeedBase: 18.5,
    pitchRateMax: 0.42,
    rollRateMax: 0.82,
    yawRateMax: 0.38,
    steerRateMax: 0.56,
    weathercockGain: 1.1,
    rateResponsiveness: 7.0,
    maxHudPitchDeg: 30,
    gearHeight: 1.66, // Amphibious wheels extend below fixed pontoons
    bellyClearance: 1.42, // Pontoon bottoms
    hasFloats: true,
    waterlineHeight: 1.56, // Keeps fuselage dry while pontoons sit in the water
    waterContactThresholdUp: 1.62,
    waterContactThresholdDown: 1.72,
    waterSafeGearUpMps: 5.4,     // ~1063 FPM! Much higher water landing tolerance
    waterSafeGearDownMps: 2.9,   // ~570 FPM even if wheels are left down
    waterSafeUpY: 0.66,          // Tolerates larger bank angles on water
    waterSafeMinPitchRad: -0.32,
    waterDragGearUp: 0.09,       // Sleek pontoons glide & allow water takeoffs
    waterDragGearDown: 0.42,
    landBounceMps: 2.15,
    landHardCrashMps: 5.1,
    leftWingProbes: [
      new THREE.Vector3(-3.5, 0.9, -0.15),
      new THREE.Vector3(-5.85, 0.92, -0.15),
    ],
    rightWingProbes: [
      new THREE.Vector3(3.5, 0.9, -0.15),
      new THREE.Vector3(5.85, 0.92, -0.15),
    ],
    leftHTailProbes: [
      new THREE.Vector3(-1.25, 0.28, 5.15),
      new THREE.Vector3(-1.66, 0.28, 5.35),
    ],
    rightHTailProbes: [
      new THREE.Vector3(1.25, 0.28, 5.15),
      new THREE.Vector3(1.66, 0.28, 5.35),
    ],
    vTailProbes: [
      new THREE.Vector3(0, 1.38, 5.25),
      new THREE.Vector3(0, 1.74, 5.2),
    ],
    ventralTailProbe: new THREE.Vector3(0, -0.02, 4.95),
    bodyCrashProbes: [
      { label: 'TOP', local: new THREE.Vector3(0, 0.92, 0.2), isBelly: false },
      { label: 'LEFT SIDE', local: new THREE.Vector3(-0.7, 0.05, 0.1), isBelly: false },
      { label: 'RIGHT SIDE', local: new THREE.Vector3(0.7, 0.05, 0.1), isBelly: false },
      { label: 'NOSE', local: new THREE.Vector3(0, -0.1, -2.92), isBelly: false },
      { label: 'PONTOONS', local: new THREE.Vector3(-0.78, -1.36, -0.6), isBelly: true },
      { label: 'PONTOONS', local: new THREE.Vector3(0.78, -1.36, -0.6), isBelly: true },
      { label: 'PONTOONS', local: new THREE.Vector3(-0.78, -1.36, 1.1), isBelly: true },
      { label: 'PONTOONS', local: new THREE.Vector3(0.78, -1.36, 1.1), isBelly: true },
    ],
  },

  jet: {
    id: 'jet',
    name: 'Viper-X Interceptor',
    role: 'Tactical Fighter Jet',
    badge: 'JET · 1200 KTS',
    description: 'Twin-tail swept delta fighter capable of 800 KTS level, 1200 KTS dive, full 360° loops/inverted flight, ±80° HUD, and 60° flaps.',
    stats: { speed: 100, mobility: 98, water: 20, flaps: 95 },
    mass: 2850,
    maxStaticThrust: 37500,
    thrustSpeedLimit: 1030, // Gentle taper: ~22,500 N at 800 KTS & 1200 KTS
    minThrustFactor: 0.6,
    baseCd0: 0.0106,        // Tuned for ~800 KTS (411.5 m/s) level & ~1200 KTS (617 m/s) steep dive
    allowAerobatics: true,  // Full inverted flight & 360° loops without auto-level fighting pilot
    wingArea: 20.5,
    flapSteps: [0, 20, 45, 60],
    flapLiftGain: 0.62,
    flapDragGain: 0.075,
    baseCl: 0.01,           // Symmetric supersonic airfoil: flies level near 0 deg AoA at 800 KTS!
    clSlope: 3.45,
    minCl: -1.75,           // Strong inverted lift for sustained upside-down flight
    maxCl: 1.9,
    criticalAoa: 0.46,      // ~26 deg high-alpha maneuverability
    stallSpeedBase: 16.0,
    pitchRateMax: 1.35,     // Fast crisp loops (~77 deg/s)
    rollRateMax: 2.55,      // Fast crisp aileron rolls (~146 deg/s)
    yawRateMax: 0.68,
    steerRateMax: 0.72,
    turnGCap: 10.5,         // Fly-by-wire 10.5G turn limiter prevents 45° sideways stall skids
    weathercockGain: 2.4,   // Strong directional tail stability locks nose into quick turns
    rateResponsiveness: 14.0,
    maxHudPitchDeg: 80,
    gearHeight: 1.24,
    bellyClearance: 0.52,
    hasFloats: false,
    waterlineHeight: 0.68,
    waterContactThresholdUp: 0.74,
    waterContactThresholdDown: 1.2,
    waterSafeGearUpMps: 2.3,
    waterSafeGearDownMps: 1.25,
    waterSafeUpY: 0.8,
    waterSafeMinPitchRad: -0.22,
    waterDragGearUp: 0.26,
    waterDragGearDown: 0.78,
    landBounceMps: 2.35,
    landHardCrashMps: 5.8,
    leftWingProbes: [
      new THREE.Vector3(-2.6, -0.02, 0.55),
      new THREE.Vector3(-4.85, -0.02, 1.35),
    ],
    rightWingProbes: [
      new THREE.Vector3(2.6, -0.02, 0.55),
      new THREE.Vector3(4.85, -0.02, 1.35),
    ],
    leftHTailProbes: [
      new THREE.Vector3(-1.35, 0.02, 4.65),
      new THREE.Vector3(-1.95, 0.02, 4.95),
    ],
    rightHTailProbes: [
      new THREE.Vector3(1.35, 0.02, 4.65),
      new THREE.Vector3(1.95, 0.02, 4.95),
    ],
    vTailProbes: [
      new THREE.Vector3(-0.92, 1.25, 4.55),
      new THREE.Vector3(0.92, 1.25, 4.55),
    ],
    ventralTailProbe: new THREE.Vector3(0, -0.26, 4.45),
    bodyCrashProbes: [
      { label: 'TOP', local: new THREE.Vector3(0, 0.78, -0.5), isBelly: false },
      { label: 'LEFT SIDE', local: new THREE.Vector3(-0.72, 0.0, 0.0), isBelly: false },
      { label: 'RIGHT SIDE', local: new THREE.Vector3(0.72, 0.0, 0.0), isBelly: false },
      { label: 'NOSE', local: new THREE.Vector3(0, -0.04, -3.95), isBelly: false },
      { label: 'BELLY', local: new THREE.Vector3(0, -0.48, -1.2), isBelly: true },
      { label: 'BELLY', local: new THREE.Vector3(0, -0.48, 1.2), isBelly: true },
    ],
  },

  roadster: {
    id: 'roadster',
    name: 'Tesla Roadster',
    role: 'SpaceX Thruster Supercar',
    badge: 'EV · SPACEX',
    description: 'Crimson electric supercar with SpaceX cold-gas thrusters. Rockets down Runway 36 and pitches skyward for Starman aerobatics.',
    stats: { speed: 78, mobility: 88, water: 20, flaps: 65 },
    mass: 1350,
    maxStaticThrust: 23500,
    thrustSpeedLimit: 420,
    minThrustFactor: 0.45,
    baseCd0: 0.016,
    allowAerobatics: true,
    wingArea: 14.0,
    flapSteps: [0, 20, 45], // Active rear aero wing / thruster vectoring
    flapLiftGain: 0.42,
    flapDragGain: 0.045,
    baseCl: 0.0,            // Glued to the road until you pitch up to launch
    clSlope: 3.6,
    minCl: -1.5,
    maxCl: 1.75,
    criticalAoa: 0.45,
    stallSpeedBase: 14.0,
    pitchRateMax: 1.15,
    rollRateMax: 2.1,
    yawRateMax: 0.7,
    steerRateMax: 1.15,     // Nimble sports-car ground steering
    turnGCap: 9.0,
    weathercockGain: 1.9,
    rateResponsiveness: 12.5,
    maxHudPitchDeg: 80,
    gearHeight: 0.72,       // Ground clearance from car center to bottom of 4 tires
    bellyClearance: 0.32,   // Chassis floor clearance when wheels tucked
    hasFloats: false,
    waterlineHeight: 0.48,
    waterContactThresholdUp: 0.54,
    waterContactThresholdDown: 0.78,
    waterSafeGearUpMps: 2.2,
    waterSafeGearDownMps: 2.2,
    waterSafeUpY: 0.78,
    waterSafeMinPitchRad: -0.24,
    waterDragGearUp: 0.28,
    waterDragGearDown: 0.48,
    landBounceMps: 2.4,
    landHardCrashMps: 6.2,
    leftWingProbes: [],
    rightWingProbes: [],
    leftHTailProbes: [],
    rightHTailProbes: [],
    vTailProbes: [],
    ventralTailProbe: null,
    bodyCrashProbes: [
      { label: 'ROOF', local: new THREE.Vector3(0, 0.72, 0.15), isBelly: false },
      { label: 'LEFT DOOR', local: new THREE.Vector3(-1.02, 0.05, 0.0), isBelly: false },
      { label: 'RIGHT DOOR', local: new THREE.Vector3(1.02, 0.05, 0.0), isBelly: false },
      { label: 'FRONT BUMPER', local: new THREE.Vector3(0, -0.04, -2.28), isBelly: false },
      { label: 'REAR BUMPER', local: new THREE.Vector3(0, 0.02, 2.25), isBelly: false },
      { label: 'CHASSIS', local: new THREE.Vector3(0, -0.32, -1.0), isBelly: true },
      { label: 'CHASSIS', local: new THREE.Vector3(0, -0.32, 1.0), isBelly: true },
    ],
  },
};
