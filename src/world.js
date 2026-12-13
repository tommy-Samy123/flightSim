import * as THREE from 'three';
import {
  AIRPORTS,
  CITY_DISTRICTS,
  getAirportConnectorOffsets,
  getTerrainBiomeColor,
  getTerrainHeight,
  hash2D,
  isOnPavedSurface,
  RUNWAY,
  WATER_LEVEL,
  WORLD_CENTER_X,
  WORLD_CENTER_Z,
  WORLD_SIZE,
  worldToAirportLocal,
} from './worldData.js';

export { AIRPORTS, getTerrainHeight, isOnPavedSurface, RUNWAY };

function createRunwayNumberTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#f1f5f9';
  ctx.font = '900 144px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

const CHUNK_SIZE = 4000;
const CHUNK_RADIUS = 6; // -6..+6 => 13x13 = 52,000 x 52,000 m
const LOD_SEGMENTS = [72, 24, 8]; // Exact 3x multiples minimize edge seams

function buildChunkMesh(cx, cz, segments, sharedMat) {
  const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const worldCx = cx * CHUNK_SIZE;
  const worldCz = cz * CHUNK_SIZE;
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i) + worldCx;
    const z = pos.getZ(i) + worldCz;
    pos.setX(i, x);
    pos.setZ(i, z);

    const h = getTerrainHeight(x, z);
    pos.setY(i, h);

    const [r, g, b] = getTerrainBiomeColor(x, z, h);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, sharedMat);
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

function chunkHasLand(cx, cz) {
  const worldCx = cx * CHUNK_SIZE;
  const worldCz = cz * CHUNK_SIZE;
  const half = CHUNK_SIZE * 0.5;
  for (let ix = -2; ix <= 2; ix += 1) {
    for (let iz = -2; iz <= 2; iz += 1) {
      const x = worldCx + (ix / 2) * half;
      const z = worldCz + (iz / 2) * half;
      if (getTerrainHeight(x, z) > -14.8) {
        return true;
      }
    }
  }
  return false;
}

function createTerrainStreamer(scene) {
  const terrainGroup = new THREE.Group();
  scene.add(terrainGroup);

  const sharedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const chunks = [];
  for (let cz = -CHUNK_RADIUS; cz <= CHUNK_RADIUS; cz += 1) {
    for (let cx = -CHUNK_RADIUS; cx <= CHUNK_RADIUS; cx += 1) {
      if (!chunkHasLand(cx, cz)) continue;
      chunks.push({
        cx,
        cz,
        worldX: cx * CHUNK_SIZE,
        worldZ: cz * CHUNK_SIZE,
        meshes: [null, null, null],
        activeLod: -1,
      });
    }
  }

  function setChunkLod(chunk, lod) {
    if (chunk.activeLod === lod && chunk.meshes[lod]) return false;
    let builtNow = false;
    if (!chunk.meshes[lod]) {
      chunk.meshes[lod] = buildChunkMesh(chunk.cx, chunk.cz, LOD_SEGMENTS[lod], sharedMat);
      chunk.meshes[lod].visible = false;
      terrainGroup.add(chunk.meshes[lod]);
      builtNow = true;
    }
    if (chunk.activeLod >= 0 && chunk.meshes[chunk.activeLod]) {
      chunk.meshes[chunk.activeLod].visible = false;
    }
    chunk.meshes[lod].visible = true;
    chunk.activeLod = lod;
    return builtNow;
  }

  function getTargetLod(dist) {
    if (dist <= 10500) return 0;
    if (dist <= 22500) return 1;
    return 2;
  }

  function preloadAround(focusX, focusZ) {
    for (const chunk of chunks) {
      const dist = Math.hypot(chunk.worldX - focusX, chunk.worldZ - focusZ);
      const targetLod = getTargetLod(dist);
      setChunkLod(chunk, targetLod);
    }
  }

  // Initial synchronous build around starting airport + distant horizon LODs
  preloadAround(0, -350);

  function update(focusX, focusZ) {
    // Sort closest first so approaching canyons/islands upgrade immediately
    let buildsThisFrame = 0;
    const candidates = [];
    for (const chunk of chunks) {
      const dist = Math.hypot(chunk.worldX - focusX, chunk.worldZ - focusZ);
      const targetLod = getTargetLod(dist);
      if (chunk.activeLod !== targetLod) {
        candidates.push({ chunk, targetLod, dist });
      }
    }
    if (candidates.length === 0) return;
    candidates.sort((a, b) => a.dist - b.dist);

    for (const item of candidates) {
      if (item.chunk.meshes[item.targetLod]) {
        setChunkLod(item.chunk, item.targetLod);
      } else if (buildsThisFrame < 2) {
        setChunkLod(item.chunk, item.targetLod);
        buildsThisFrame += 1;
      }
    }
  }

  return { preloadAround, update };
}

function createSharedAirportMaterials() {
  return {
    asphalt: new THREE.MeshStandardMaterial({
      color: 0x262c36,
      roughness: 0.88,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    apron: new THREE.MeshStandardMaterial({
      color: 0x3b424d,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    whitePaint: new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    yellowPaint: new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    edgeLight: new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.4,
    }),
    papiRed: new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.6,
    }),
    papiWhite: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xf8fafc,
      emissiveIntensity: 1.6,
    }),
    wall: new THREE.MeshStandardMaterial({ color: 0xdbeafe, flatShading: true, roughness: 0.75 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x475569, flatShading: true, roughness: 0.5 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x334155, flatShading: true, roughness: 0.65 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0369a1,
      emissiveIntensity: 0.28,
      roughness: 0.15,
      metalness: 0.6,
    }),
    windsock: new THREE.MeshStandardMaterial({
      color: 0xf97316,
      side: THREE.DoubleSide,
      flatShading: true,
    }),
  };
}

function buildSingleAirport(airport, mats) {
  const group = new THREE.Group();
  group.position.set(airport.centerX, airport.elevation, airport.centerZ);
  group.rotation.y = -THREE.MathUtils.degToRad(airport.headingDeg);

  const halfLen = airport.length * 0.5;
  const s = airport.apronSide; // +1 East/Right or -1 West/Left

  // Main Runway
  const runwayMesh = new THREE.Mesh(new THREE.BoxGeometry(airport.width, 0.14, airport.length), mats.asphalt);
  runwayMesh.position.set(0, 0.02, 0);
  runwayMesh.receiveShadow = true;
  group.add(runwayMesh);

  // Runway edge lines
  for (const side of [-1, 1]) {
    const edgeStripe = new THREE.Mesh(new THREE.PlaneGeometry(0.9, airport.length - 12), mats.whitePaint);
    edgeStripe.rotation.x = -Math.PI / 2;
    edgeStripe.position.set(side * (airport.width * 0.5 - 1.4), 0.105, 0);
    edgeStripe.receiveShadow = true;
    group.add(edgeStripe);
  }

  // Centerline dashes
  const dashGeo = new THREE.PlaneGeometry(0.85, 18);
  for (let lz = -halfLen + 95; lz <= halfLen - 95; lz += 36) {
    const dash = new THREE.Mesh(dashGeo, mats.whitePaint);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.105, lz);
    dash.receiveShadow = true;
    group.add(dash);
  }

  // Threshold piano keys, aiming blocks, and runway designators
  for (const dir of [1, -1]) {
    const thresholdZ = dir * (halfLen - 16);
    for (let i = -5; i <= 5; i += 1) {
      if (i === 0) continue;
      const key = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 22), mats.whitePaint);
      key.rotation.x = -Math.PI / 2;
      key.position.set(i * 3.1, 0.108, thresholdZ);
      group.add(key);
    }

    for (const side of [-1, 1]) {
      const aimBlock = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 34), mats.whitePaint);
      aimBlock.rotation.x = -Math.PI / 2;
      aimBlock.position.set(side * 8.5, 0.108, thresholdZ - dir * 135);
      group.add(aimBlock);
    }

    const labelText = dir === 1 ? airport.runways[0] : airport.runways[1];
    const labelMat = new THREE.MeshBasicMaterial({
      map: createRunwayNumberTexture(labelText),
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const labelPlane = new THREE.Mesh(new THREE.PlaneGeometry(15, 18), labelMat);
    labelPlane.rotation.x = -Math.PI / 2;
    if (dir === -1) labelPlane.rotation.z = Math.PI;
    labelPlane.position.set(0, 0.115, thresholdZ - dir * 42);
    group.add(labelPlane);
  }

  // Parallel Taxiway + Connectors + Apron
  const taxiX = s * 58;
  const taxiway = new THREE.Mesh(new THREE.BoxGeometry(18, 0.1, airport.length - 40), mats.asphalt);
  taxiway.position.set(taxiX, 0.01, 0);
  taxiway.receiveShadow = true;
  group.add(taxiway);

  const taxiLine = new THREE.Mesh(new THREE.PlaneGeometry(0.45, airport.length - 60), mats.yellowPaint);
  taxiLine.rotation.x = -Math.PI / 2;
  taxiLine.position.set(taxiX, 0.075, 0);
  group.add(taxiLine);

  const connX = s * 35;
  const connLineGeo = new THREE.PlaneGeometry(36, 0.45);
  for (const cz of getAirportConnectorOffsets(airport)) {
    const conn = new THREE.Mesh(new THREE.BoxGeometry(28, 0.1, 16), mats.asphalt);
    conn.position.set(connX, 0.01, cz);
    conn.receiveShadow = true;
    group.add(conn);

    const connLine = new THREE.Mesh(connLineGeo, mats.yellowPaint);
    connLine.rotation.x = -Math.PI / 2;
    connLine.position.set(s * 39, 0.075, cz);
    group.add(connLine);
  }

  const apron = new THREE.Mesh(new THREE.BoxGeometry(78, 0.1, 460), mats.apron);
  apron.position.set(s * 106, 0.015, 0);
  apron.receiveShadow = true;
  group.add(apron);

  // Runway Edge Lights (instanced)
  const lightGeo = new THREE.BoxGeometry(0.45, 0.65, 0.45);
  const edgeZCount = Math.floor(airport.length / 60) + 1;
  const edgeLights = new THREE.InstancedMesh(lightGeo, mats.edgeLight, edgeZCount * 2);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let lz = -halfLen; lz <= halfLen; lz += 60) {
    for (const side of [-1, 1]) {
      dummy.position.set(side * (airport.width * 0.5 + 1.2), 0.35, lz);
      dummy.updateMatrix();
      edgeLights.setMatrixAt(idx, dummy.matrix);
      idx += 1;
    }
  }
  group.add(edgeLights);

  // PAPI Approach Lights at primary threshold
  for (let i = 0; i < 4; i += 1) {
    const papi = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.8), i >= 2 ? mats.papiRed : mats.papiWhite);
    papi.position.set(-s * (28 + i * 3.2), 0.35, halfLen - 150);
    group.add(papi);
  }

  // Airport accent stripe along terminal roof
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(airport.accentHex),
    emissive: new THREE.Color(airport.accentHex),
    emissiveIntensity: 0.35,
    flatShading: true,
  });

  // ATC Control Tower
  const towerGroup = new THREE.Group();
  towerGroup.position.set(s * 148, 0, -40);

  const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 7.2, 34, 8), mats.wall);
  towerBase.position.y = 17;
  towerBase.castShadow = true;
  towerBase.receiveShadow = true;
  towerGroup.add(towerBase);

  const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 6.8, 6.2, 8), mats.glass);
  towerCab.position.y = 37;
  towerCab.castShadow = true;
  towerGroup.add(towerCab);

  const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(10.5, 3.2, 8), mats.roof);
  towerRoof.position.y = 41.7;
  towerRoof.castShadow = true;
  towerGroup.add(towerRoof);

  const radarArm = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.1, 0.7), mats.darkMetal);
  radarArm.position.y = 44.5;
  towerGroup.add(radarArm);
  group.add(towerGroup);

  // Two Aircraft Hangars
  for (const hz of [135, -35]) {
    const hangar = new THREE.Group();
    hangar.position.set(s * 145, 0, hz);

    const body = new THREE.Mesh(new THREE.BoxGeometry(34, 12, 42), mats.wall);
    body.position.y = 6;
    body.castShadow = true;
    body.receiveShadow = true;
    hangar.add(body);

    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 18, 42.4, 6, 1, false, 0, Math.PI),
      mats.roof
    );
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.position.y = 12;
    roof.scale.set(1, 0.45, 1);
    roof.castShadow = true;
    hangar.add(roof);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9.5, 26), mats.darkMetal);
    door.position.set(-s * 17.1, 4.75, 0);
    hangar.add(door);

    group.add(hangar);
  }

  // Terminal Building
  const terminal = new THREE.Mesh(new THREE.BoxGeometry(28, 12, 82), mats.wall);
  terminal.position.set(s * 152, 6, -135);
  terminal.castShadow = true;
  terminal.receiveShadow = true;
  group.add(terminal);

  const terminalGlass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5.8, 68), mats.glass);
  terminalGlass.position.set(s * 137.8, 6.5, -135);
  group.add(terminalGlass);

  const terminalTrim = new THREE.Mesh(new THREE.BoxGeometry(29.2, 1.1, 83), accentMat);
  terminalTrim.position.set(s * 152, 12.1, -135);
  group.add(terminalTrim);

  // Windsock near primary threshold
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 9, 6), mats.darkMetal);
  pole.position.set(-s * 34, 4.5, halfLen - 140);
  pole.castShadow = true;
  group.add(pole);

  const windsock = new THREE.Mesh(new THREE.ConeGeometry(0.75, 4.2, 8, 1, true), mats.windsock);
  windsock.rotation.z = -Math.PI / 2 + 0.2;
  windsock.position.set(-s * 34 + 2, 8.7, halfLen - 140);
  group.add(windsock);

  return { group, radarArm, windsock };
}

function buildAllAirports(scene) {
  const mats = createSharedAirportMaterials();
  const refs = [];
  for (const airport of AIRPORTS) {
    const built = buildSingleAirport(airport, mats);
    scene.add(built.group);
    refs.push(built);
  }
  return refs;
}

function buildCitiesAndLandmarks(scene) {
  const cityGroup = new THREE.Group();

  // Shared materials per theme for smooth 60 FPS performance even with 3 large cities
  const themes = {
    skyharbor: {
      walls: [0x94a3b8, 0xcbd5e1, 0x64748b, 0x7c8ea6, 0xd6cfc2].map(
        (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.78 })
      ),
      roofs: [0x334155, 0x991b1b, 0x1e3a8a, 0x3f6212].map(
        (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true })
      ),
      accent: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
      }),
      maxHeights: { 'SkyHarbor Downtown': 115, 'East Ridge Midtown': 74, Southport: 32 },
      counts: { 'SkyHarbor Downtown': 52, 'East Ridge Midtown': 38, Southport: 28 },
    },
    vertex: {
      walls: [0x1e293b, 0x334155, 0x475569, 0x9a3412, 0x78350f, 0x0f172a].map(
        (c) =>
          new THREE.MeshStandardMaterial({
            color: c,
            flatShading: true,
            roughness: 0.35,
            metalness: 0.48,
          })
      ),
      roofs: [0xb45309, 0x0284c7, 0x334155].map(
        (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, metalness: 0.35 })
      ),
      accent: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.9,
      }),
      maxHeights: { 'Vertex Core': 185, 'Copper Heights': 142, 'Mesa Tech Park': 88 },
      counts: { 'Vertex Core': 76, 'Copper Heights': 58, 'Mesa Tech Park': 42 },
    },
    crescent: {
      walls: [0xf1e7d8, 0xe2d5c1, 0xf5cba7, 0x99f6e4, 0xcbd5e1, 0xd4a373].map(
        (c) =>
          new THREE.MeshStandardMaterial({
            color: c,
            flatShading: true,
            roughness: 0.65,
            metalness: 0.12,
          })
      ),
      roofs: [0xc2410c, 0x0d9488, 0x1d4ed8, 0xb45309].map(
        (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true })
      ),
      accent: new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x0d9488,
        emissiveIntensity: 0.55,
      }),
      maxHeights: { 'Crescent Downtown': 160, 'Harbor Promenade': 115, 'Emerald Point': 68 },
      counts: { 'Crescent Downtown': 74, 'Harbor Promenade': 56, 'Emerald Point': 38 },
    },
    azure: {
      walls: [0xf8fafc, 0xfecdd3, 0x99f6e4, 0xfde68a, 0xe2e8f0].map(
        (c) =>
          new THREE.MeshStandardMaterial({
            color: c,
            flatShading: true,
            roughness: 0.55,
            metalness: 0.14,
          })
      ),
      roofs: [0xe11d48, 0x0d9488, 0x0284c7, 0xf97316].map(
        (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true })
      ),
      accent: new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 0.55,
      }),
      maxHeights: { 'Azure Bayfront': 135, 'Coral Marina': 86 },
      counts: { 'Azure Bayfront': 64, 'Coral Marina': 44 },
    },
  };

  const spireMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.5, roughness: 0.3 });
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const coneGeo = new THREE.ConeGeometry(0.75, 1, 4);
  const cylGeo = new THREE.CylinderGeometry(0.3, 0.7, 1, 6);

  for (const district of CITY_DISTRICTS) {
    const cfg = themes[district.theme];
    const count = cfg.counts[district.name] || 40;
    const maxH = cfg.maxHeights[district.name] || 90;

    for (let i = 0; i < count; i += 1) {
      const rx = hash2D(i * 3.17 + district.cx * 0.01, district.cz * 0.01) - 0.5;
      const rz = hash2D(district.cx * 0.01, i * 5.73 + district.cz * 0.01) - 0.5;
      const x = district.cx + rx * district.radiusX * 2;
      const z = district.cz + rz * district.radiusZ * 2;

      // Keep airport runways, taxiways, and approach paths completely clear of buildings
      let blockedByAirport = false;
      for (const ap of AIRPORTS) {
        const { lx, lz } = worldToAirportLocal(ap, x, z);
        if (Math.abs(lx) < 260 && Math.abs(lz) < ap.length * 0.5 + 240) {
          blockedByAirport = true;
          break;
        }
      }
      if (blockedByAirport) continue;

      const groundY = getTerrainHeight(x, z);
      if (groundY < WATER_LEVEL + 0.6) continue;

      const w = 16 + hash2D(x * 0.1, z * 0.1) * 26;
      const d = 16 + hash2D(z * 0.1, x * 0.1) * 26;
      const distFactor = Math.max(0.28, 1 - Math.hypot(rx, rz) * 1.15);
      const h = 12 + Math.pow(hash2D(x + 9, z - 4), 1.45) * maxH * distFactor;

      const wallMat = cfg.walls[i % cfg.walls.length];
      const bldg = new THREE.Mesh(boxGeo, wallMat);
      bldg.scale.set(w, h + 4, d);
      bldg.position.set(x, groundY + h * 0.5 - 2, z);
      bldg.castShadow = true;
      bldg.receiveShadow = true;
      cityGroup.add(bldg);

      if (district.theme === 'vertex' && h > 55) {
        // Futuristic glowing sky-crown band & stepped upper tier
        const tierH = h * 0.24;
        const tier = new THREE.Mesh(boxGeo, cfg.walls[(i + 2) % cfg.walls.length]);
        tier.scale.set(w * 0.68, tierH, d * 0.68);
        tier.position.set(x, groundY + h + tierH * 0.5, z);
        tier.castShadow = true;
        cityGroup.add(tier);

        const crown = new THREE.Mesh(boxGeo, cfg.accent);
        crown.scale.set(w * 0.71, 1.8, d * 0.71);
        crown.position.set(x, groundY + h + tierH - 0.5, z);
        cityGroup.add(crown);

        if (h > 95) {
          const spire = new THREE.Mesh(cylGeo, spireMat);
          spire.scale.set(1, 20, 1);
          spire.position.set(x, groundY + h + tierH + 10, z);
          cityGroup.add(spire);
        }
      } else if (district.theme === 'crescent' && h > 50) {
        // Stepped Art-Deco crown
        const stepH = h * 0.2;
        const step = new THREE.Mesh(boxGeo, cfg.walls[(i + 1) % cfg.walls.length]);
        step.scale.set(w * 0.72, stepH, d * 0.72);
        step.position.set(x, groundY + h + stepH * 0.5, z);
        cityGroup.add(step);

        const cap = new THREE.Mesh(coneGeo, cfg.roofs[i % cfg.roofs.length]);
        cap.scale.set(w * 0.72, 10, d * 0.72);
        cap.rotation.y = Math.PI / 4;
        cap.position.set(x, groundY + h + stepH + 5, z);
        cityGroup.add(cap);
      } else if (h < 28) {
        const roof = new THREE.Mesh(coneGeo, cfg.roofs[i % cfg.roofs.length]);
        const roofScale = Math.max(w, d);
        roof.scale.set(roofScale, 6, roofScale);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(x, groundY + h + 3, z);
        roof.castShadow = true;
        cityGroup.add(roof);
      } else if (h > 70) {
        const spire = new THREE.Mesh(cylGeo, spireMat);
        spire.scale.set(0.9, 15, 0.9);
        spire.position.set(x, groundY + h + 7.5, z);
        cityGroup.add(spire);
      }
    }
  }

  // --- UNIQUE LANDMARK 1: Vertex Metropolis Stadium Dome & Twin Skybridge Towers ---
  const vBaseY = getTerrainHeight(4420, -4580);
  const stadiumBase = new THREE.Mesh(
    new THREE.CylinderGeometry(110, 122, 26, 20),
    themes.vertex.walls[0]
  );
  stadiumBase.position.set(4420, vBaseY + 11, -4580);
  stadiumBase.castShadow = true;
  stadiumBase.receiveShadow = true;
  cityGroup.add(stadiumBase);

  const stadiumDome = new THREE.Mesh(
    new THREE.SphereGeometry(106, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
    themes.vertex.accent
  );
  stadiumDome.position.set(4420, vBaseY + 18, -4580);
  stadiumDome.scale.set(1, 0.45, 1);
  cityGroup.add(stadiumDome);

  // Twin Skybridge Towers in Vertex Core
  const tbY = getTerrainHeight(4040, -4740);
  for (const side of [-45, 45]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(32, 205, 32), themes.vertex.walls[1]);
    tower.position.set(4040 + side, tbY + 100, -4740);
    tower.castShadow = true;
    cityGroup.add(tower);
  }
  const skyBridge = new THREE.Mesh(new THREE.BoxGeometry(92, 12, 20), themes.vertex.accent);
  skyBridge.position.set(4040, tbY + 148, -4740);
  cityGroup.add(skyBridge);

  // --- UNIQUE LANDMARK 2: Crescent Bay Harbor Pier, Giant Ferris Wheel & Bay Bridge ---
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x785334, flatShading: true });
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(28, 3.2, 290), pierMat);
  pierDeck.position.set(-4150, WATER_LEVEL + 2.2, 2580);
  pierDeck.receiveShadow = true;
  cityGroup.add(pierDeck);

  // Harbor Ferris Wheel on the Pier (grounded A-frame legs + rotating wheel & upright gondolas)
  const ferrisBase = new THREE.Group();
  ferrisBase.position.set(-4150, WATER_LEVEL + 3.8, 2680);

  const hubHeight = 48;
  const wheelRadius = 38;
  const legSpanX = 22;
  const legLen = Math.hypot(legSpanX, hubHeight);
  const legAngle = Math.atan2(legSpanX, hubHeight);

  // Stationary A-frame support legs on both sides of the wheel
  for (const sideZ of [-6, 6]) {
    for (const sideX of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2.6, legLen, 2.6), spireMat);
      leg.position.set(sideX * legSpanX * 0.5, hubHeight * 0.5, sideZ);
      leg.rotation.z = sideX * legAngle;
      leg.castShadow = true;
      ferrisBase.add(leg);
    }
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 15, 10), spireMat);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(0, hubHeight, 0);
  ferrisBase.add(axle);

  // Rotating rotor (dual rims + spokes + upright hanging gondolas)
  const wheelRotor = new THREE.Group();
  wheelRotor.position.set(0, hubHeight, 0);
  for (const rimZ of [-3.2, 3.2]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(wheelRadius, 1.4, 8, 24), themes.crescent.accent);
    rim.position.z = rimZ;
    wheelRotor.add(rim);
  }
  const gondolaColors = [0xf43f5e, 0xf59e0b, 0x38bdf8, 0x22c55e];
  const gondolaMats = gondolaColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true })
  );
  const gondolas = [];
  const spokeCount = 12;
  for (let i = 0; i < spokeCount; i += 1) {
    const ang = (i / spokeCount) * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    for (const rimZ of [-3.2, 3.2]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.9, wheelRadius, 0.9), spireMat);
      spoke.position.set(cosA * wheelRadius * 0.5, sinA * wheelRadius * 0.5, rimZ);
      spoke.rotation.z = ang - Math.PI / 2;
      wheelRotor.add(spoke);
    }

    const gondola = new THREE.Group();
    gondola.position.set(cosA * wheelRadius, sinA * wheelRadius, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.4, 6.2), gondolaMats[i % gondolaMats.length]);
    cabin.position.y = -3.2;
    cabin.castShadow = true;
    gondola.add(cabin);
    wheelRotor.add(gondola);
    gondolas.push(gondola);
  }
  ferrisBase.add(wheelRotor);
  cityGroup.add(ferrisBase);

  // Coastal Suspension Bridge spanning East-West from Crescent Bay shore (x=-3420) to Offshore Island (x=-2600) at z=2650
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(-3010, WATER_LEVEL + 16, 2650);
  bridgeGroup.rotation.y = Math.PI / 2;
  const spanHalf = 410; // spans x = -3420 .. -2600

  const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0x475569, flatShading: true });
  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(26, 3.5, spanHalf * 2 - 140), bridgeDeckMat);
  bridgeGroup.add(bridgeDeck);

  // Sloped approach ramps & concrete abutments grounded firmly into both shores
  const bridgePylonMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, flatShading: true });
  const abutmentMat = new THREE.MeshStandardMaterial({ color: 0x64748b, flatShading: true });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, flatShading: true });

  for (const endDir of [-1, 1]) {
    // Sloped ramp connecting elevated span (y=0 local -> 13m world) down to shore ground (~2-3m world)
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(26, 3.5, 110), bridgeDeckMat);
    ramp.position.set(0, -5.2, endDir * (spanHalf - 25));
    ramp.rotation.x = endDir * 0.095;
    bridgeGroup.add(ramp);

    // Solid concrete shore abutment pier extending deep into land
    const abutment = new THREE.Mesh(new THREE.BoxGeometry(30, 26, 48), abutmentMat);
    abutment.position.set(0, -18, endDir * (spanHalf + 18));
    abutment.castShadow = true;
    abutment.receiveShadow = true;
    bridgeGroup.add(abutment);
  }

  for (const bz of [-160, 160]) {
    for (const bx of [-13, 13]) {
      // Tower extending down to seabed caisson
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(5.5, 96, 7.5), bridgePylonMat);
      pylon.position.set(bx, 22, bz);
      pylon.castShadow = true;
      bridgeGroup.add(pylon);

      // Underwater/shore concrete caisson base
      const caisson = new THREE.Mesh(new THREE.BoxGeometry(10, 24, 14), abutmentMat);
      caisson.position.set(bx, -22, bz);
      bridgeGroup.add(caisson);

      // Diagonal suspension cables from tower top toward midspan and shore
      for (const cableLen of [135, -135]) {
        const cable = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 155), cableMat);
        cable.position.set(bx, 34, bz + cableLen * 0.55);
        cable.rotation.x = cableLen > 0 ? 0.39 : -0.39;
        bridgeGroup.add(cable);
      }
    }
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(31, 5, 6), bridgePylonMat);
    crossBar.position.set(0, 64, bz);
    bridgeGroup.add(crossBar);
  }
  cityGroup.add(bridgeGroup);

  // SkyHarbor Coastal Lighthouse on western point
  const lhY = getTerrainHeight(-760, 120);
  if (lhY > WATER_LEVEL) {
    const lhTower = new THREE.Mesh(
      new THREE.CylinderGeometry(3.5, 6.2, 36, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, flatShading: true })
    );
    lhTower.position.set(-760, lhY + 18, 120);
    lhTower.castShadow = true;
    cityGroup.add(lhTower);

    const lhBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.2, 5, 10),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.5 })
    );
    lhBeacon.position.set(-760, lhY + 38, 120);
    cityGroup.add(lhBeacon);
  }

  // Azure Port Harbor Pier & Lighthouse on Second Island
  const azurePier = new THREE.Mesh(new THREE.BoxGeometry(240, 3.2, 26), pierMat);
  azurePier.position.set(14950, WATER_LEVEL + 2.2, 11750);
  azurePier.receiveShadow = true;
  cityGroup.add(azurePier);

  const azLhY = getTerrainHeight(15150, 10750);
  if (azLhY > WATER_LEVEL) {
    const azTower = new THREE.Mesh(
      new THREE.CylinderGeometry(3.5, 6.2, 38, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, flatShading: true })
    );
    azTower.position.set(15150, azLhY + 19, 10750);
    azTower.castShadow = true;
    cityGroup.add(azTower);

    const azBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.2, 5, 10),
      themes.azure.accent
    );
    azBeacon.position.set(15150, azLhY + 40, 10750);
    cityGroup.add(azBeacon);
  }

  scene.add(cityGroup);
  return { wheelRotor, gondolas };
}

function isNearAnyAirportOrCity(x, z) {
  for (const ap of AIRPORTS) {
    if (Math.hypot(x - ap.centerX, z - ap.centerZ) < ap.length * 0.65) {
      return true;
    }
  }
  for (const d of CITY_DISTRICTS) {
    if (Math.abs(x - d.cx) < d.radiusX * 1.15 && Math.abs(z - d.cz) < d.radiusZ * 1.15) {
      return true;
    }
  }
  return false;
}

function buildForests(scene) {
  const treeCount = 2400;
  const trunkGeo = new THREE.CylinderGeometry(0.55, 0.9, 5.5, 5);
  trunkGeo.translate(0, 2.75, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, flatShading: true });

  const foliageGeo = new THREE.ConeGeometry(4.4, 14, 6);
  foliageGeo.translate(0, 10.5, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x2d6a3e, flatShading: true, roughness: 0.9 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(foliageGeo, foliageMat, treeCount);
  trunks.castShadow = true;
  crowns.castShadow = true;
  crowns.receiveShadow = true;

  const dummy = new THREE.Object3D();
  let placed = 0;
  let seed = 1;

  while (placed < treeCount && seed < 26000) {
    seed += 1;
    // Place ~80% across Main Island, ~20% across Second Island
    const onSecondIsland = seed % 5 === 0;
    const x = onSecondIsland
      ? 15500 + (hash2D(seed, 19.3) - 0.5) * 9500
      : -600 + (hash2D(seed, 19.3) - 0.5) * 24000;
    const z = onSecondIsland
      ? 12400 + (hash2D(41.7, seed) - 0.5) * 8500
      : -1200 + (hash2D(41.7, seed) - 0.5) * 22000;

    if (isNearAnyAirportOrCity(x, z)) continue;

    // Sparse trees in Redstone desert mesa
    if (x > 2200 && x < 9500 && z < -1800 && hash2D(seed * 7, 3) < 0.82) continue;

    const y = getTerrainHeight(x, z);
    if (y < 1.2 || y > 130) continue;

    const scale = 0.8 + hash2D(seed * 2, seed) * 1.1;
    dummy.position.set(x, y - 0.3, z);
    dummy.rotation.y = hash2D(seed, seed * 3) * Math.PI * 2;
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();

    trunks.setMatrixAt(placed, dummy.matrix);
    crowns.setMatrixAt(placed, dummy.matrix);
    placed += 1;
  }

  trunks.count = placed;
  crowns.count = placed;
  scene.add(trunks, crowns);
}

function buildWater(scene) {
  const waterGeo = new THREE.PlaneGeometry(80000, 80000, 48, 48);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1d6fa5,
    roughness: 0.25,
    metalness: 0.35,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(WORLD_CENTER_X, WATER_LEVEL, WORLD_CENTER_Z);
  water.receiveShadow = true;
  scene.add(water);
  return water;
}

function buildClouds(scene) {
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    flatShading: true,
    roughness: 0.95,
  });

  const clouds = [];
  for (let i = 0; i < 96; i += 1) {
    const cluster = new THREE.Group();
    const puffs = 3 + Math.floor(hash2D(i, 7) * 4);
    for (let p = 0; p < puffs; p += 1) {
      const radius = 26 + hash2D(i * 11, p) * 38;
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 0), cloudMat);
      puff.position.set(
        (p - puffs * 0.5) * 30,
        (hash2D(p, i * 3) - 0.5) * 9,
        (hash2D(i, p * 5) - 0.5) * 26
      );
      puff.scale.set(1.4, 0.55, 1.1);
      cluster.add(puff);
    }

    cluster.position.set(
      (hash2D(i * 13, 2) - 0.5) * 38000 + WORLD_CENTER_X,
      360 + hash2D(5, i * 17) * 280,
      (hash2D(9, i * 23) - 0.5) * 36000 + WORLD_CENTER_Z
    );
    cloudGroup.add(cluster);
    clouds.push(cluster);
  }

  scene.add(cloudGroup);
  return clouds;
}

export function createWorld(scene) {
  const waterMesh = buildWater(scene);
  const terrainStreamer = createTerrainStreamer(scene);
  const airportRefs = buildAllAirports(scene);
  const landmarkRefs = buildCitiesAndLandmarks(scene);
  buildForests(scene);
  const clouds = buildClouds(scene);

  return {
    preloadAround(x, z) {
      terrainStreamer.preloadAround(x, z);
    },
    update(dt, elapsed, focusPosition) {
      const fx = focusPosition ? focusPosition.x : 0;
      const fz = focusPosition ? focusPosition.z : 0;

      // Infinite ocean grid snapped to 2 km increments around the aircraft
      waterMesh.position.x = Math.round(fx / 2000) * 2000;
      waterMesh.position.z = Math.round(fz / 2000) * 2000;

      terrainStreamer.update(fx, fz);

      for (const ap of airportRefs) {
        ap.radarArm.rotation.y += dt * 1.4;
        ap.windsock.rotation.y = Math.sin(elapsed * 2.4) * 0.14;
      }
      if (landmarkRefs.wheelRotor) {
        landmarkRefs.wheelRotor.rotation.z += dt * 0.18;
        for (const gondola of landmarkRefs.gondolas) {
          gondola.rotation.z = -landmarkRefs.wheelRotor.rotation.z;
        }
      }
      for (const cloud of clouds) {
        cloud.position.x += dt * 4.5;
        if (cloud.position.x > 22000) cloud.position.x = -22000;
      }
    },
  };
}
