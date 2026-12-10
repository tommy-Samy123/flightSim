export const WORLD_CENTER_X = 0;
export const WORLD_CENTER_Z = -350;
export const WORLD_SIZE = 24000;
export const WORLD_HALF_SIZE = WORLD_SIZE * 0.5;
export const PHYSICS_MAX_RANGE = 11000;
export const WATER_LEVEL = -3.0;

export const AIRPORTS = [
  {
    id: 'KSKY',
    name: 'SkyHarbor Intl',
    city: 'SkyHarbor',
    subtitle: 'Central Coastal Valley',
    centerX: 0,
    centerZ: -350,
    elevation: 0,
    headingDeg: 360,
    length: 1400,
    width: 42,
    runways: ['36', '18'],
    apronSide: 1,
    accentHex: '#38bdf8',
    theme: 'skyharbor',
  },
  {
    id: 'KVTX',
    name: 'Vertex Mesa Intl',
    city: 'Vertex Metropolis',
    subtitle: 'Redstone Canyon Plateau',
    centerX: 4600,
    centerZ: -4100,
    elevation: 74,
    headingDeg: 60,
    length: 1650,
    width: 44,
    runways: ['06', '24'],
    apronSide: 1,
    accentHex: '#f59e0b',
    theme: 'vertex',
  },
  {
    id: 'KCRN',
    name: 'Crescent Bay Intl',
    city: 'Crescent Bay',
    subtitle: 'Azure Harbor Peninsula',
    centerX: -4300,
    centerZ: 3100,
    elevation: 1.5,
    headingDeg: 115,
    length: 1550,
    width: 42,
    runways: ['11', '29'],
    apronSide: -1,
    accentHex: '#22c55e',
    theme: 'crescent',
  },
];

export const AIRPORT_MAP = Object.fromEntries(AIRPORTS.map((a) => [a.id, a]));

export const RUNWAY = {
  centerX: AIRPORTS[0].centerX,
  centerZ: AIRPORTS[0].centerZ,
  width: AIRPORTS[0].width,
  length: AIRPORTS[0].length,
  startZ: AIRPORTS[0].centerZ + AIRPORTS[0].length * 0.5, // Threshold RWY 36
  endZ: AIRPORTS[0].centerZ - AIRPORTS[0].length * 0.5,   // Threshold RWY 18
  elevation: 0.05,
};

export const CITY_DISTRICTS = [
  // SkyHarbor (KSKY)
  { airportId: 'KSKY', name: 'SkyHarbor Downtown', cx: -430, cz: -460, radiusX: 160, radiusZ: 240, theme: 'skyharbor' },
  { airportId: 'KSKY', name: 'East Ridge Midtown', cx: 540, cz: -640, radiusX: 170, radiusZ: 200, theme: 'skyharbor' },
  { airportId: 'KSKY', name: 'Southport', cx: -300, cz: 260, radiusX: 120, radiusZ: 120, theme: 'skyharbor' },

  // Vertex Metropolis (KVTX) — larger futuristic tech metropolis
  { airportId: 'KVTX', name: 'Vertex Core', cx: 4050, cz: -4750, radiusX: 380, radiusZ: 340, theme: 'vertex' },
  { airportId: 'KVTX', name: 'Copper Heights', cx: 5050, cz: -4920, radiusX: 310, radiusZ: 280, theme: 'vertex' },
  { airportId: 'KVTX', name: 'Mesa Tech Park', cx: 4950, cz: -3320, radiusX: 250, radiusZ: 220, theme: 'vertex' },

  // Crescent Bay (KCRN) — larger coastal harbor skyline & boardwalk city
  { airportId: 'KCRN', name: 'Crescent Downtown', cx: -3780, cz: 2280, radiusX: 390, radiusZ: 320, theme: 'crescent' },
  { airportId: 'KCRN', name: 'Harbor Promenade', cx: -4780, cz: 2220, radiusX: 320, radiusZ: 260, theme: 'crescent' },
  { airportId: 'KCRN', name: 'Emerald Point', cx: -3320, cz: 3220, radiusX: 240, radiusZ: 240, theme: 'crescent' },
];

export function hash2D(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x, z, octaves = 4) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    value += amp * (valueNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.04;
    amp *= 0.48;
  }
  return value;
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function worldToAirportLocal(airport, x, z) {
  const rad = (airport.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fz = -Math.cos(rad);
  const rx = Math.cos(rad);
  const rz = Math.sin(rad);
  const dx = x - airport.centerX;
  const dz = z - airport.centerZ;
  return {
    lx: dx * rx + dz * rz,
    lz: -(dx * fx + dz * fz),
  };
}

export function airportLocalToWorld(airport, lx, lz) {
  const rad = (airport.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fz = -Math.cos(rad);
  const rx = Math.cos(rad);
  const rz = Math.sin(rad);
  return {
    x: airport.centerX + lx * rx - lz * fx,
    z: airport.centerZ + lx * rz - lz * fz,
  };
}

function getAirportPadInfo(airport, x, z) {
  const { lx, lz } = worldToAirportLocal(airport, x, z);
  const halfLen = airport.length * 0.5;
  const minX = airport.apronSide > 0 ? -220 : -295;
  const maxX = airport.apronSide > 0 ? 295 : 220;
  const dx = lx < minX ? minX - lx : lx > maxX ? lx - maxX : 0;
  const dz = Math.max(0, Math.abs(lz) - (halfLen + 230));
  const dist = Math.hypot(dx, dz);
  return { dist, lx, lz };
}

function getRiverChannelDepth(x, z) {
  // Winding scenic river flowing from northern alpine glaciers through the eastern valley into Crescent Bay
  const riverCenterX =
    1750 +
    Math.sin(z * 0.00055) * 680 +
    Math.cos(z * 0.0013) * 260 -
    smoothstep(300, 3600, z) * 3200;
  const dist = Math.abs(x - riverCenterX);
  const halfWidth = 105 + smoothstep(-2500, 3500, z) * 140;
  if (dist > halfWidth + 240) return 0;
  return (1 - smoothstep(halfWidth * 0.45, halfWidth + 210, dist));
}

/**
 * Deterministic terrain height query used by both terrain mesh generation and ground physics.
 */
export function getTerrainHeight(x, z) {
  // Base rolling topography
  const baseHills = fbm(x * 0.00075, z * 0.00075, 4) * 68;
  const detailRidges = Math.pow(Math.max(0, fbm(x * 0.00055 + 11.3, z * 0.00055 - 7.1, 3)), 1.45) * 210;

  // Northern & Northwestern Alpine Mountain Range (dramatic snow-capped peaks)
  const alpineNorth = smoothstep(-1400, -5600, z) * (1 - smoothstep(1400, 4200, x));
  const alpineWest = smoothstep(-1800, -6800, x) * smoothstep(900, -4500, z);
  const alpineMask = Math.max(alpineNorth, alpineWest * 0.85);
  const alpinePeaks =
    alpineMask *
    (75 + Math.pow(Math.abs(fbm(x * 0.00048 - 3.7, z * 0.00048 + 5.2, 4)), 1.25) * 380);

  // Southeastern Foothills & Highland Ridge
  const seMask = smoothstep(1400, 5600, x) * smoothstep(800, 5200, z);
  const seHills = seMask * (45 + detailRidges * 0.9);

  // Northeastern Redstone Mesa & Canyonlands (terraced mesas around KVTX)
  const mesaMask = smoothstep(1100, 3300, x) * smoothstep(-600, -2400, z);
  const rawMesa = 74 + fbm(x * 0.0006 + 19.1, z * 0.0006 - 4.3, 3) * 115;
  const terracedMesa = Math.round(rawMesa / 26) * 26 + (rawMesa % 26) * 0.25;
  const canyonCut = smoothstep(0.68, 0.92, Math.abs(fbm(x * 0.00042 + 2.4, z * 0.00042 + 9.1, 2))) * 68;
  const mesaContrib = mesaMask * (Math.max(12, terracedMesa) - canyonCut);

  // Southwestern Crescent Bay & Archipelago
  const bayDiag = smoothstep(900, 3300, -x * 0.68 + z * 0.72);
  const islandNoise = fbm(x * 0.00065 - 8.4, z * 0.00065 + 14.2, 3);
  const islands = bayDiag * smoothstep(0.24, 0.56, islandNoise) * 42;
  const bayDrop = bayDiag * 44;

  let naturalH =
    12 +
    baseHills * (1 - mesaMask * 0.55) +
    detailRidges * 0.42 * (1 - bayDiag * 0.85) +
    alpinePeaks +
    seHills +
    mesaContrib +
    islands -
    bayDrop;

  // Carve winding river valley (avoiding airport plateaus below)
  const riverFactor = getRiverChannelDepth(x, z);
  if (riverFactor > 0.001) {
    const riverBed = -5.4;
    naturalH = naturalH * (1 - riverFactor) + riverBed * riverFactor;
  }

  // Blend in flat airport plateaus + adjacent city benches
  let finalH = naturalH;

  // 1. KSKY plateau (elevation 0)
  const kskyPad = getAirportPadInfo(AIRPORTS[0], x, z);
  const kskyKeepFlat = smoothstep(0, 340, kskyPad.dist);
  if (kskyKeepFlat <= 0.0001) return 0;
  finalH *= kskyKeepFlat;

  // 2. KVTX plateau + Vertex Metropolis urban mesa bench (elevation 74)
  const kvtxPad = getAirportPadInfo(AIRPORTS[1], x, z);
  const vertexCityDist = Math.hypot(Math.max(0, Math.abs(x - 4550) - 760), Math.max(0, Math.abs(z + 4550) - 620));
  const kvtxFlatDist = Math.min(kvtxPad.dist, vertexCityDist * 1.15);
  const kvtxBlend = 1 - smoothstep(0, 420, kvtxFlatDist);
  if (kvtxBlend > 0.0001) {
    finalH = finalH * (1 - kvtxBlend) + AIRPORTS[1].elevation * kvtxBlend;
  }

  // 3. KCRN coastal peninsula + Crescent Bay urban shore (uniform 1.5m elevation so no hill overlaps runway)
  const kcrnPad = getAirportPadInfo(AIRPORTS[2], x, z);
  if (kcrnPad.dist <= 0.001) {
    return AIRPORTS[2].elevation;
  }
  const crescentCityDist = Math.hypot(Math.max(0, Math.abs(x + 4100) - 760), Math.max(0, Math.abs(z - 2550) - 520));
  const kcrnFlatDist = Math.min(kcrnPad.dist, crescentCityDist * 1.1);
  const kcrnBlend = 1 - smoothstep(0, 420, kcrnFlatDist);
  if (kcrnBlend > 0.0001) {
    finalH = finalH * (1 - kcrnBlend) + AIRPORTS[2].elevation * kcrnBlend;
  }

  if (finalH < -14) finalH = -14;
  return finalH;
}

/**
 * Shared biome RGB [0..1] used by both 3D terrain vertex colors and the 2D navigation map base.
 */
export function getTerrainBiomeColor(x, z, h) {
  // Region weights
  const mesaWeight = smoothstep(1400, 3400, x) * smoothstep(-700, -2500, z);
  const coastWeight = smoothstep(1100, 3500, -x * 0.65 + z * 0.72);

  if (h < -2.3) {
    // Sandy seabed
    return [0.74, 0.68, 0.5];
  }
  if (h < 0.8 && coastWeight > 0.25) {
    // Golden coastal beach
    return [0.85, 0.78, 0.56];
  }
  if (h > 195) {
    // Alpine snow peaks
    return [0.89, 0.93, 0.97];
  }
  if (h > 125) {
    // High granite / slate ridge (or warm sandstone cliff in mesa region)
    const t = Math.min(1, (h - 125) / 70);
    if (mesaWeight > 0.4) {
      return [0.68 + t * 0.14, 0.43 + t * 0.22, 0.31 + t * 0.28];
    }
    return [0.42 + t * 0.3, 0.44 + t * 0.3, 0.43 + t * 0.32];
  }

  // Mid-altitude terrain: blend lush valley grass, redstone mesa, and coastal turf
  const grass = [0.27, 0.49, 0.23];
  const mesa = [0.72, 0.44, 0.26];
  const coast = [0.32, 0.54, 0.33];

  const elevFade = Math.min(1, Math.max(0, h) / 110);
  let r = grass[0] * (1 - elevFade * 0.2) + 0.12 * elevFade;
  let g = grass[1] * (1 - elevFade * 0.25);
  let b = grass[2] * (1 - elevFade * 0.15) + 0.08 * elevFade;

  if (mesaWeight > 0.01) {
    r = r * (1 - mesaWeight) + mesa[0] * mesaWeight;
    g = g * (1 - mesaWeight) + mesa[1] * mesaWeight;
    b = b * (1 - mesaWeight) + mesa[2] * mesaWeight;
  }
  if (coastWeight > 0.01) {
    r = r * (1 - coastWeight * 0.45) + coast[0] * (coastWeight * 0.45);
    g = g * (1 - coastWeight * 0.45) + coast[1] * (coastWeight * 0.45);
    b = b * (1 - coastWeight * 0.45) + coast[2] * (coastWeight * 0.45);
  }

  return [r, g, b];
}

export function getAirportConnectorOffsets(airport) {
  const endOffset = airport.length * 0.5 - 70;
  const midOffset = Math.round(endOffset / 3);
  return [endOffset, midOffset, -midOffset, -endOffset];
}

/**
 * Returns true when the aircraft is over paved airport surfaces at ANY airport.
 */
export function isOnPavedSurface(x, z) {
  for (const airport of AIRPORTS) {
    const { lx, lz } = worldToAirportLocal(airport, x, z);
    const halfLen = airport.length * 0.5;
    const halfW = airport.width * 0.5 + 1.5;

    const onRunway = Math.abs(lx) <= halfW && Math.abs(lz) <= halfLen + 8;

    const s = airport.apronSide;
    const taxiX = s * 58;
    const onTaxiway =
      Math.abs(lx - taxiX) <= 12 && Math.abs(lz) <= halfLen - 20;

    const apronMinX = s > 0 ? 68 : -148;
    const apronMaxX = s > 0 ? 148 : -68;
    const onApron = lx >= apronMinX && lx <= apronMaxX && lz >= -230 && lz <= 230;

    const connMinX = s > 0 ? 20 : -70;
    const connMaxX = s > 0 ? 70 : -20;
    const connOffsets = getAirportConnectorOffsets(airport);
    const onConnector =
      lx >= connMinX &&
      lx <= connMaxX &&
      connOffsets.some((cz) => Math.abs(lz - cz) <= 12);

    if (onRunway || onTaxiway || onApron || onConnector) {
      return true;
    }
  }
  return false;
}

export function getNearestAirport(x, z) {
  let best = AIRPORTS[0];
  let bestDist = Infinity;
  for (const airport of AIRPORTS) {
    const d = Math.hypot(x - airport.centerX, z - airport.centerZ);
    if (d < bestDist) {
      bestDist = d;
      best = airport;
    }
  }
  return { airport: best, distanceMeters: bestDist, distanceNm: bestDist / 1852 };
}
