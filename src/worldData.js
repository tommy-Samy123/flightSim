export const WORLD_CENTER_X = 0;
export const WORLD_CENTER_Z = 0;
export const WORLD_SIZE = 52000;
export const WORLD_HALF_SIZE = WORLD_SIZE * 0.5;
export const PHYSICS_MAX_RANGE = 25000;
export const WATER_LEVEL = -3.0;

export const AIRPORTS = [
  {
    id: 'KSKY',
    name: 'SkyHarbor Intl',
    city: 'SkyHarbor',
    subtitle: 'Central Emerald Valley',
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
  {
    id: 'KAZR',
    name: 'Azure Isle Intl',
    city: 'Azure Port',
    subtitle: 'Outer Tropical Island',
    centerX: 13800,
    centerZ: 11800,
    elevation: 5.5,
    headingDeg: 320,
    length: 1600,
    width: 42,
    runways: ['32', '14'],
    apronSide: 1,
    accentHex: '#f43f5e',
    theme: 'azure',
  },
];

export const AIRPORT_MAP = Object.fromEntries(AIRPORTS.map((a) => [a.id, a]));

export const RUNWAY = {
  centerX: AIRPORTS[0].centerX,
  centerZ: AIRPORTS[0].centerZ,
  width: AIRPORTS[0].width,
  length: AIRPORTS[0].length,
  startZ: AIRPORTS[0].centerZ + AIRPORTS[0].length * 0.5,
  endZ: AIRPORTS[0].centerZ - AIRPORTS[0].length * 0.5,
  elevation: 0.05,
};

export const CITY_DISTRICTS = [
  // SkyHarbor (KSKY)
  { airportId: 'KSKY', name: 'SkyHarbor Downtown', cx: -430, cz: -460, radiusX: 160, radiusZ: 240, theme: 'skyharbor' },
  { airportId: 'KSKY', name: 'East Ridge Midtown', cx: 540, cz: -640, radiusX: 170, radiusZ: 200, theme: 'skyharbor' },
  { airportId: 'KSKY', name: 'Southport', cx: -300, cz: 260, radiusX: 120, radiusZ: 120, theme: 'skyharbor' },

  // Vertex Metropolis (KVTX)
  { airportId: 'KVTX', name: 'Vertex Core', cx: 4050, cz: -4750, radiusX: 380, radiusZ: 340, theme: 'vertex' },
  { airportId: 'KVTX', name: 'Copper Heights', cx: 5050, cz: -4920, radiusX: 310, radiusZ: 280, theme: 'vertex' },
  { airportId: 'KVTX', name: 'Mesa Tech Park', cx: 4950, cz: -3320, radiusX: 250, radiusZ: 220, theme: 'vertex' },

  // Crescent Bay (KCRN)
  { airportId: 'KCRN', name: 'Crescent Downtown', cx: -3780, cz: 2280, radiusX: 390, radiusZ: 320, theme: 'crescent' },
  { airportId: 'KCRN', name: 'Harbor Promenade', cx: -4780, cz: 2220, radiusX: 320, radiusZ: 260, theme: 'crescent' },
  { airportId: 'KCRN', name: 'Emerald Point', cx: -3320, cz: 3220, radiusX: 240, radiusZ: 240, theme: 'crescent' },

  // Azure Port (KAZR — Second Island)
  { airportId: 'KAZR', name: 'Azure Bayfront', cx: 14720, cz: 11220, radiusX: 360, radiusZ: 320, theme: 'azure' },
  { airportId: 'KAZR', name: 'Coral Marina', cx: 14920, cz: 12450, radiusX: 280, radiusZ: 260, theme: 'azure' },
];

// Canyon Run 1: Long (~14.5 km) Redstone Grand Canyon winding down into Suncrest Valley
const REDSTONE_CANYON_PTS = [
  [2100, -11200],
  [4400, -9800],
  [6500, -7900],
  [7400, -5600],
  [6800, -3200],
  [7900, -900],
  [8500, 1400],
  [8300, 3600], // flares into Suncrest Valley
];

// Canyon Run 2: (~9.5 km) Glacier Gorge through the Northwest Alpine Mountains
const GLACIER_CANYON_PTS = [
  [-8600, -8400],
  [-7400, -6800],
  [-8200, -4900],
  [-6900, -3100],
  [-7500, -1300],
  [-6500, 500], // opens into western foothills
];

function evaluateSplineDist(x, z, pts) {
  let bestDistSq = Infinity;
  let bestT = 0;
  const segCount = pts.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    const proj = lenSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / lenSq)) : 0;
    const px = ax + proj * vx;
    const pz = az + proj * vz;
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestT = (i + proj) / segCount;
    }
  }
  return { dist: Math.sqrt(bestDistSq), t: bestT };
}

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
  const riverCenterX =
    1750 +
    Math.sin(z * 0.00055) * 680 +
    Math.cos(z * 0.0013) * 260 -
    smoothstep(300, 3600, z) * 3200;
  const dist = Math.abs(x - riverCenterX);
  const halfWidth = 105 + smoothstep(-2500, 3500, z) * 140;
  if (dist > halfWidth + 240) return 0;
  return 1 - smoothstep(halfWidth * 0.45, halfWidth + 210, dist);
}

function getMainIslandMask(x, z) {
  const coastNoise = fbm(x * 0.00016 + 3.1, z * 0.00016 - 2.7, 3) * 0.16;
  const normR = Math.hypot((x + 600) / 12800, (z + 1200) / 11800) + coastNoise;
  return 1 - smoothstep(0.84, 1.07, normR);
}

function getSecondIslandMask(x, z) {
  const coastNoise = fbm(x * 0.00028 - 5.4, z * 0.00028 + 8.2, 3) * 0.15;
  const normR = Math.hypot((x - 15500) / 5300, (z - 12400) / 4700) + coastNoise;
  return 1 - smoothstep(0.82, 1.06, normR);
}

/**
 * Deterministic terrain height query used by both terrain chunk generation and ground physics.
 */
export function getTerrainHeight(x, z) {
  const mainMask = getMainIslandMask(x, z);
  const secondMask = getSecondIslandMask(x, z);

  // Pure deep ocean outside both islands
  if (mainMask <= 0.0005 && secondMask <= 0.0005) {
    return -15.0;
  }

  let naturalH = -15.0;

  if (mainMask > 0.0005) {
    const baseHills = fbm(x * 0.00075, z * 0.00075, 4) * 68;
    const detailRidges = Math.pow(Math.max(0, fbm(x * 0.00055 + 11.3, z * 0.00055 - 7.1, 3)), 1.45) * 210;

    // Northern & Northwestern Alpine Mountain Range
    const alpineNorth = smoothstep(-1400, -6800, z) * (1 - smoothstep(1400, 4200, x));
    const alpineWest = smoothstep(-2200, -8500, x) * smoothstep(1200, -6200, z);
    const alpineMask = Math.max(alpineNorth, alpineWest * 0.9);
    const alpinePeaks =
      alpineMask *
      (85 + Math.pow(Math.abs(fbm(x * 0.00048 - 3.7, z * 0.00048 + 5.2, 4)), 1.25) * 370);

    // Southeastern Foothills
    const seMask = smoothstep(1400, 5600, x) * smoothstep(800, 5200, z);
    const seHills = seMask * (45 + detailRidges * 0.9);

    // Northeastern Redstone Mesa & Highlands
    const mesaMask = smoothstep(1100, 3300, x) * smoothstep(-600, -2400, z);
    const rawMesa = 74 + fbm(x * 0.0006 + 19.1, z * 0.0006 - 4.3, 3) * 115;
    const terracedMesa = Math.round(rawMesa / 26) * 26 + (rawMesa % 26) * 0.25;
    const mesaContrib = mesaMask * Math.max(18, terracedMesa);

    // Southwestern Crescent Bay & Archipelago
    const bayDiag = smoothstep(900, 3300, -x * 0.68 + z * 0.72);
    const islandNoise = fbm(x * 0.00065 - 8.4, z * 0.00065 + 14.2, 3);
    const islands = bayDiag * smoothstep(0.24, 0.56, islandNoise) * 42;
    const bayDrop = bayDiag * 44;

    let mainH =
      14 +
      baseHills * (1 - mesaMask * 0.55) +
      detailRidges * 0.42 * (1 - bayDiag * 0.85) +
      alpinePeaks +
      seHills +
      mesaContrib +
      islands -
      bayDrop;

    // --- CANYON RUN 1: Long Redstone Grand Canyon finishing into Suncrest Valley ---
    const c1 = evaluateSplineDist(x, z, REDSTONE_CANYON_PTS);
    if (c1.dist < 1500) {
      const exitFlare = smoothstep(0.76, 1.0, c1.t);
      const halfFloor = 130 + exitFlare * 720;
      const rimWidth = halfFloor + 260 + exitFlare * 420;
      if (c1.dist < rimWidth + 450) {
        // Raised dramatic canyon rim walls along the upper/mid canyon
        const wallBulge =
          (1 - exitFlare) *
          smoothstep(halfFloor, halfFloor + 220, c1.dist) *
          (1 - smoothstep(rimWidth, rimWidth + 450, c1.dist)) *
          135;
        mainH += wallBulge;

        // Carve clean canyon trench down to flyable floor, opening smoothly into green Suncrest Valley
        const carveBlend = 1 - smoothstep(halfFloor * 0.82, halfFloor + 210, c1.dist);
        if (carveBlend > 0.001) {
          const canyonFloorY = 10 + (1 - c1.t) * 14 + fbm(x * 0.0015, z * 0.0015, 2) * 3;
          mainH = mainH * (1 - carveBlend) + canyonFloorY * carveBlend;
        }
      }
    }

    // Smooth Suncrest Valley basin at the south end of Redstone Canyon
    const suncrestDist = Math.hypot((x - 8400) / 1800, (z - 3600) / 1700);
    const suncrestBlend = 1 - smoothstep(0.45, 1.05, suncrestDist);
    if (suncrestBlend > 0.001) {
      const valleyY = 12 + fbm(x * 0.0008, z * 0.0008, 2) * 7;
      mainH = mainH * (1 - suncrestBlend) + valleyY * suncrestBlend;
    }

    // --- CANYON RUN 2: Northwest Glacier Gorge ---
    const c2 = evaluateSplineDist(x, z, GLACIER_CANYON_PTS);
    if (c2.dist < 1200) {
      const exitFlare2 = smoothstep(0.78, 1.0, c2.t);
      const halfFloor2 = 120 + exitFlare2 * 520;
      const rimWidth2 = halfFloor2 + 240 + exitFlare2 * 300;
      if (c2.dist < rimWidth2 + 400) {
        const wallBulge2 =
          (1 - exitFlare2) *
          smoothstep(halfFloor2, halfFloor2 + 200, c2.dist) *
          (1 - smoothstep(rimWidth2, rimWidth2 + 400, c2.dist)) *
          150;
        mainH += wallBulge2;

        const carveBlend2 = 1 - smoothstep(halfFloor2 * 0.8, halfFloor2 + 190, c2.dist);
        if (carveBlend2 > 0.001) {
          const glacialStream = c2.dist < 42 ? -4.5 : 14 + (1 - c2.t) * 18;
          mainH = mainH * (1 - carveBlend2) + glacialStream * carveBlend2;
        }
      }
    }

    // Winding central river
    const riverFactor = getRiverChannelDepth(x, z);
    if (riverFactor > 0.001) {
      mainH = mainH * (1 - riverFactor) + -5.4 * riverFactor;
    }

    // Blend Main Island cleanly into surrounding ocean
    naturalH = -15.0 * (1 - mainMask) + mainH * mainMask;
  }

  // --- SECOND ISLAND (Azure Island, SE across the ocean) ---
  if (secondMask > 0.0005) {
    const islHills = fbm(x * 0.00085 + 7.2, z * 0.00085 - 3.9, 4) * 48;
    const peakDist = Math.hypot(x - 17500, z - 12900);
    const volcano = Math.max(0, 1 - peakDist / 2400) * 265;
    const crater = peakDist < 420 ? (1 - peakDist / 420) * 85 : 0;
    const islH = 14 + islHills + volcano - crater;
    const islFinal = -15.0 * (1 - secondMask) + islH * secondMask;
    naturalH = Math.max(naturalH, islFinal);
  }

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

  // 3. KCRN coastal peninsula + Crescent Bay urban shore (uniform 1.5m)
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

  // 4. KAZR Second Island airport + Azure Port coastal terrace (elevation 5.5m)
  const kazrPad = getAirportPadInfo(AIRPORTS[3], x, z);
  if (kazrPad.dist <= 0.001) {
    return AIRPORTS[3].elevation;
  }
  const azureCityDist = Math.hypot(Math.max(0, Math.abs(x - 14800) - 640), Math.max(0, Math.abs(z - 11800) - 960));
  const kazrFlatDist = Math.min(kazrPad.dist, azureCityDist * 1.15);
  const kazrBlend = 1 - smoothstep(0, 380, kazrFlatDist);
  if (kazrBlend > 0.0001) {
    finalH = finalH * (1 - kazrBlend) + AIRPORTS[3].elevation * kazrBlend;
  }

  if (finalH < -15) finalH = -15;
  return finalH;
}

/**
 * Shared biome RGB [0..1] used by both 3D terrain chunks and the 2D navigation map base.
 */
export function getTerrainBiomeColor(x, z, h) {
  const mesaWeight = smoothstep(1400, 3400, x) * smoothstep(-700, -2500, z) * getMainIslandMask(x, z);
  const coastWeight = smoothstep(1100, 3500, -x * 0.65 + z * 0.72);
  const secondIslandWeight = getSecondIslandMask(x, z);
  const suncrestValley = 1 - smoothstep(0.5, 1.15, Math.hypot((x - 8400) / 1800, (z - 3600) / 1700));

  if (h < -2.3) {
    return [0.74, 0.68, 0.5];
  }
  if (h < 1.2 && (coastWeight > 0.25 || secondIslandWeight > 0.1 || getMainIslandMask(x, z) < 0.55)) {
    return [0.87, 0.8, 0.58];
  }
  if (h > 205) {
    return secondIslandWeight > 0.4 ? [0.36, 0.34, 0.38] : [0.9, 0.94, 0.98];
  }
  if (h > 125) {
    const t = Math.min(1, (h - 125) / 70);
    if (mesaWeight > 0.35) {
      return [0.7 + t * 0.12, 0.41 + t * 0.2, 0.28 + t * 0.24];
    }
    if (secondIslandWeight > 0.4) {
      return [0.28 + t * 0.14, 0.38 + t * 0.04, 0.26 + t * 0.1];
    }
    return [0.42 + t * 0.3, 0.44 + t * 0.3, 0.43 + t * 0.32];
  }

  const grass = [0.27, 0.49, 0.23];
  const mesa = [0.74, 0.43, 0.25];
  const tropical = [0.22, 0.58, 0.3];

  const elevFade = Math.min(1, Math.max(0, h) / 110);
  let r = grass[0] * (1 - elevFade * 0.2) + 0.12 * elevFade;
  let g = grass[1] * (1 - elevFade * 0.25);
  let b = grass[2] * (1 - elevFade * 0.15) + 0.08 * elevFade;

  const effectiveMesa = mesaWeight * (1 - suncrestValley * 0.85);
  if (effectiveMesa > 0.01) {
    r = r * (1 - effectiveMesa) + mesa[0] * effectiveMesa;
    g = g * (1 - effectiveMesa) + mesa[1] * effectiveMesa;
    b = b * (1 - effectiveMesa) + mesa[2] * effectiveMesa;
  }

  if (secondIslandWeight > 0.05) {
    r = r * (1 - secondIslandWeight) + tropical[0] * secondIslandWeight;
    g = g * (1 - secondIslandWeight) + tropical[1] * secondIslandWeight;
    b = b * (1 - secondIslandWeight) + tropical[2] * secondIslandWeight;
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
