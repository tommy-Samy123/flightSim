import * as THREE from 'three';

export const RUNWAY = {
  centerX: 0,
  centerZ: -350,
  width: 42,
  length: 1400,
  startZ: 350,  // Threshold RWY 36
  endZ: -1050,  // Threshold RWY 18
  elevation: 0.05,
};

function hash2D(ix, iz) {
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

function fbm(x, z, octaves = 4) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    value += amp * (valueNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.05;
    amp *= 0.48;
  }
  return value;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic terrain height query used by both terrain mesh generation and ground physics.
 */
export function getTerrainHeight(x, z) {
  // Flatten a generous plateau around the runway, taxiway, and airport buildings
  const dx = Math.max(0, Math.abs(x - 35) - 185);
  const dz = Math.max(0, Math.max(z - 520, -1220 - z));
  const airportDist = Math.hypot(dx, dz);
  const airportMask = smoothstep(0, 320, airportDist);

  if (airportMask <= 0.0001) {
    return 0;
  }

  const baseHills = fbm(x * 0.0011, z * 0.0011, 4) * 95;
  const ridges = Math.pow(Math.max(0, fbm(x * 0.00065 + 11.3, z * 0.00065 - 7.1, 3)), 1.6) * 290;

  // Dramatic mountain ring in the distance
  const distFromCenter = Math.hypot(x, z + 350);
  const mountainRing = smoothstep(950, 2300, distFromCenter) * (120 + ridges * 0.85);

  // Coastal basin to the southwest
  const coastDrop = smoothstep(700, 1400, -x * 0.7 + z * 0.45) * 48;

  let h = (baseHills + ridges * 0.45 + mountainRing - coastDrop) * airportMask;
  if (h < -14) h = -14;
  return h;
}

/**
 * Returns true when the aircraft is over paved airport surfaces (runway, taxiway, or apron).
 */
export function isOnPavedSurface(x, z) {
  const onRunway =
    Math.abs(x - RUNWAY.centerX) <= RUNWAY.width * 0.5 + 1.5 &&
    z <= RUNWAY.startZ + 8 &&
    z >= RUNWAY.endZ - 8;

  const onTaxiway =
    x >= 46 &&
    x <= 70 &&
    z <= RUNWAY.startZ - 20 &&
    z >= RUNWAY.endZ + 20;

  const onApron = x >= 68 && x <= 145 && z >= -260 && z <= 120;

  // Connector taxiways
  const onConnector =
    x >= 20 &&
    x <= 70 &&
    (Math.abs(z - 280) <= 12 || Math.abs(z + 250) <= 12 || Math.abs(z + 980) <= 12);

  return onRunway || onTaxiway || onApron || onConnector;
}

function createRunwayNumberTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#f1f5f9';
  ctx.font = '900 150px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

function buildTerrainMesh() {
  const size = 16000;
  const segments = 180;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const color = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 350;
    pos.setZ(i, z);

    const h = getTerrainHeight(x, z);
    pos.setY(i, h);

    if (h < -2.2) {
      color.setHex(0xc2b280); // Sand / seabed
    } else if (h < 2.5) {
      color.setHex(0x4d7c3f); // Airport grass / meadow
    } else if (h < 55) {
      const t = (h - 2.5) / 52.5;
      color.setRGB(
        0.28 + t * 0.08,
        0.51 - t * 0.12,
        0.23 - t * 0.04
      );
    } else if (h < 155) {
      const t = (h - 55) / 100;
      color.setRGB(
        0.38 + t * 0.14,
        0.41 + t * 0.08,
        0.34 + t * 0.1
      );
    } else {
      color.setHex(0xe2e8f0); // Snow-dusted peaks
    }

    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function buildAirport(scene) {
  const airportGroup = new THREE.Group();

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x262c36,
    roughness: 0.88,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const whitePaintMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const yellowPaintMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Main Runway 36 / 18
  const runwayMesh = new THREE.Mesh(
    new THREE.BoxGeometry(RUNWAY.width, 0.14, RUNWAY.length),
    asphaltMat
  );
  runwayMesh.position.set(RUNWAY.centerX, 0.02, RUNWAY.centerZ);
  runwayMesh.receiveShadow = true;
  airportGroup.add(runwayMesh);

  // Runway edge lines
  for (const side of [-1, 1]) {
    const edgeStripe = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, RUNWAY.length - 12),
      whitePaintMat
    );
    edgeStripe.rotation.x = -Math.PI / 2;
    edgeStripe.position.set(side * (RUNWAY.width * 0.5 - 1.4), 0.105, RUNWAY.centerZ);
    edgeStripe.receiveShadow = true;
    airportGroup.add(edgeStripe);
  }

  // Centerline dashes
  const dashGeo = new THREE.PlaneGeometry(0.85, 18);
  for (let z = RUNWAY.endZ + 95; z <= RUNWAY.startZ - 95; z += 36) {
    const dash = new THREE.Mesh(dashGeo, whitePaintMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.105, z);
    dash.receiveShadow = true;
    airportGroup.add(dash);
  }

  // Threshold piano keys & aiming point markings on both ends
  for (const dir of [1, -1]) {
    const thresholdZ = dir === 1 ? RUNWAY.startZ - 16 : RUNWAY.endZ + 16;
    for (let i = -5; i <= 5; i += 1) {
      if (i === 0) continue;
      const key = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 22), whitePaintMat);
      key.rotation.x = -Math.PI / 2;
      key.position.set(i * 3.1, 0.108, thresholdZ);
      airportGroup.add(key);
    }

    // Aiming point blocks
    for (const side of [-1, 1]) {
      const aimBlock = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 34), whitePaintMat);
      aimBlock.rotation.x = -Math.PI / 2;
      aimBlock.position.set(side * 8.5, 0.108, thresholdZ - dir * 135);
      airportGroup.add(aimBlock);
    }

    // Runway Designator ("36" at South end, "18" at North end)
    const labelText = dir === 1 ? '36' : '18';
    const labelMat = new THREE.MeshBasicMaterial({
      map: createRunwayNumberTexture(labelText),
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const labelPlane = new THREE.Mesh(new THREE.PlaneGeometry(15, 18), labelMat);
    labelPlane.rotation.x = -Math.PI / 2;
    if (dir === -1) {
      labelPlane.rotation.z = Math.PI;
    }
    labelPlane.position.set(0, 0.115, thresholdZ - dir * 42);
    airportGroup.add(labelPlane);
  }

  // Parallel Taxiway + Connectors + Apron
  const taxiway = new THREE.Mesh(
    new THREE.BoxGeometry(18, 0.10, RUNWAY.length - 40),
    asphaltMat
  );
  taxiway.position.set(58, 0.01, RUNWAY.centerZ);
  taxiway.receiveShadow = true;
  airportGroup.add(taxiway);

  const taxiLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.45, RUNWAY.length - 60),
    yellowPaintMat
  );
  taxiLine.rotation.x = -Math.PI / 2;
  taxiLine.position.set(58, 0.075, RUNWAY.centerZ);
  airportGroup.add(taxiLine);

  for (const cz of [280, -250, -980]) {
    const conn = new THREE.Mesh(new THREE.BoxGeometry(28, 0.10, 16), asphaltMat);
    conn.position.set(35, 0.01, cz);
    conn.receiveShadow = true;
    airportGroup.add(conn);
  }

  const apron = new THREE.Mesh(new THREE.BoxGeometry(78, 0.10, 380), apronMat);
  apron.position.set(106, 0.015, -70);
  apron.receiveShadow = true;
  airportGroup.add(apron);

  // Runway Edge Lights (instanced)
  const lightGeo = new THREE.BoxGeometry(0.45, 0.65, 0.45);
  const edgeLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.4,
  });
  const edgeZCount = Math.floor(RUNWAY.length / 60) + 1;
  const edgeLights = new THREE.InstancedMesh(lightGeo, edgeLightMat, edgeZCount * 2);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let z = RUNWAY.endZ; z <= RUNWAY.startZ; z += 60) {
    for (const side of [-1, 1]) {
      dummy.position.set(side * (RUNWAY.width * 0.5 + 1.2), 0.35, z);
      dummy.updateMatrix();
      edgeLights.setMatrixAt(idx, dummy.matrix);
      idx += 1;
    }
  }
  airportGroup.add(edgeLights);

  // PAPI Approach Lights at RWY 36 threshold (left side)
  for (let i = 0; i < 4; i += 1) {
    const isRed = i >= 2;
    const papi = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.6, 0.8),
      new THREE.MeshStandardMaterial({
        color: isRed ? 0xef4444 : 0xffffff,
        emissive: isRed ? 0xef4444 : 0xf8fafc,
        emissiveIntensity: 1.6,
      })
    );
    papi.position.set(-28 - i * 3.2, 0.35, RUNWAY.startZ - 150);
    airportGroup.add(papi);
  }

  // Airport Buildings on East Apron
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, flatShading: true, roughness: 0.75 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x475569, flatShading: true, roughness: 0.5 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, flatShading: true, roughness: 0.65 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0369a1,
    emissiveIntensity: 0.25,
    roughness: 0.15,
    metalness: 0.6,
  });

  // ATC Control Tower
  const towerGroup = new THREE.Group();
  towerGroup.position.set(148, 0, -40);

  const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 7.2, 34, 8), wallMat);
  towerBase.position.y = 17;
  towerBase.castShadow = true;
  towerBase.receiveShadow = true;
  towerGroup.add(towerBase);

  const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 6.8, 6.2, 8), glassMat);
  towerCab.position.y = 37;
  towerCab.castShadow = true;
  towerGroup.add(towerCab);

  const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(10.5, 3.2, 8), roofMat);
  towerRoof.position.y = 41.7;
  towerRoof.castShadow = true;
  towerGroup.add(towerRoof);

  const radarArm = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.1, 0.7), darkMetalMat);
  radarArm.position.y = 44.5;
  towerGroup.add(radarArm);

  airportGroup.add(towerGroup);

  // Two Aircraft Hangars
  for (const hz of [35, -135]) {
    const hangar = new THREE.Group();
    hangar.position.set(145, 0, hz);

    const body = new THREE.Mesh(new THREE.BoxGeometry(34, 12, 42), wallMat);
    body.position.y = 6;
    body.castShadow = true;
    body.receiveShadow = true;
    hangar.add(body);

    const roof = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 42.4, 6, 1, false, 0, Math.PI), roofMat);
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.position.y = 12;
    roof.scale.set(1, 0.45, 1);
    roof.castShadow = true;
    hangar.add(roof);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 9.5, 26), darkMetalMat);
    door.position.set(-17.1, 4.75, 0);
    hangar.add(door);

    airportGroup.add(hangar);
  }

  // Terminal Building
  const terminal = new THREE.Mesh(new THREE.BoxGeometry(28, 11, 74), wallMat);
  terminal.position.set(152, 5.5, -220);
  terminal.castShadow = true;
  terminal.receiveShadow = true;
  airportGroup.add(terminal);

  const terminalGlass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5.5, 62), glassMat);
  terminalGlass.position.set(137.8, 6.2, -220);
  airportGroup.add(terminalGlass);

  // Windsock near threshold
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 9, 6), darkMetalMat);
  pole.position.set(-34, 4.5, 210);
  pole.castShadow = true;
  airportGroup.add(pole);

  const windsock = new THREE.Mesh(
    new THREE.ConeGeometry(0.75, 4.2, 8, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf97316, side: THREE.DoubleSide, flatShading: true })
  );
  windsock.rotation.z = -Math.PI / 2 + 0.2;
  windsock.position.set(-32, 8.7, 210);
  airportGroup.add(windsock);

  scene.add(airportGroup);
  return { radarArm, windsock };
}

function buildCityAndTowns(scene) {
  const buildingsGroup = new THREE.Group();
  const palette = [0x94a3b8, 0xcbd5e1, 0x64748b, 0x7c8ea6, 0xd6cfc2, 0x475569];
  const roofPalette = [0x334155, 0x991b1b, 0x1e3a8a, 0x3f6212];

  // Downtown cluster west of the airport + midtown ridge cluster
  const clusters = [
    { cx: -420, cz: -460, count: 44, spreadX: 210, spreadZ: 340, maxH: 105 },
    { cx: 520, cz: -620, count: 32, spreadX: 230, spreadZ: 280, maxH: 64 },
    { cx: -280, cz: 240, count: 24, spreadX: 160, spreadZ: 170, maxH: 26 },
  ];

  for (const cluster of clusters) {
    for (let i = 0; i < cluster.count; i += 1) {
      const rx = hash2D(i * 3.1 + cluster.cx, cluster.cz) - 0.5;
      const rz = hash2D(cluster.cx, i * 5.7 + cluster.cz) - 0.5;
      const x = cluster.cx + rx * cluster.spreadX;
      const z = cluster.cz + rz * cluster.spreadZ;
      const groundY = getTerrainHeight(x, z);
      if (groundY < 0.5) continue;

      const w = 14 + hash2D(x, z) * 22;
      const d = 14 + hash2D(z, x) * 22;
      const distFactor = 1 - Math.min(0.75, Math.hypot(rx, rz));
      const h = 10 + Math.pow(hash2D(x + 9, z - 4), 1.6) * cluster.maxH * distFactor;

      const mat = new THREE.MeshStandardMaterial({
        color: palette[i % palette.length],
        flatShading: true,
        roughness: 0.78,
      });

      const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      bldg.position.set(x, groundY + h * 0.5 - 0.5, z);
      bldg.castShadow = true;
      bldg.receiveShadow = true;
      buildingsGroup.add(bldg);

      // Pitched roof on shorter buildings, antenna spire on tall towers
      if (h < 22) {
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(Math.max(w, d) * 0.76, 5.5, 4),
          new THREE.MeshStandardMaterial({
            color: roofPalette[i % roofPalette.length],
            flatShading: true,
          })
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.set(x, groundY + h + 2.1, z);
        roof.castShadow = true;
        buildingsGroup.add(roof);
      } else if (h > 65) {
        const spire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.25, 0.6, 14, 5),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0 })
        );
        spire.position.set(x, groundY + h + 6.5, z);
        buildingsGroup.add(spire);
      }
    }
  }

  scene.add(buildingsGroup);
}

function buildForests(scene) {
  const treeCount = 650;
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

  while (placed < treeCount && seed < 4000) {
    seed += 1;
    const x = (hash2D(seed, 19.3) - 0.5) * 3400;
    const z = (hash2D(41.7, seed) - 0.5) * 3400 - 350;

    // Skip airport zone and downtown west core
    if (Math.abs(x - 35) < 220 && z < 560 && z > -1260) continue;
    if (x > -550 && x < -290 && z > -660 && z < -260) continue;

    const y = getTerrainHeight(x, z);
    if (y < 1.2 || y > 95) continue;

    const scale = 0.75 + hash2D(seed * 2, seed) * 0.95;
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
  const waterGeo = new THREE.PlaneGeometry(24000, 24000, 120, 120);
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
  water.position.y = -3.0;
  water.receiveShadow = true;
  scene.add(water);
}

function buildClouds(scene) {
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    flatShading: true,
    roughness: 0.95,
  });

  const clouds = [];
  for (let i = 0; i < 36; i += 1) {
    const cluster = new THREE.Group();
    const puffs = 3 + Math.floor(hash2D(i, 7) * 4);
    for (let p = 0; p < puffs; p += 1) {
      const radius = 18 + hash2D(i * 11, p) * 26;
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 0), cloudMat);
      puff.position.set(
        (p - puffs * 0.5) * 24,
        (hash2D(p, i * 3) - 0.5) * 8,
        (hash2D(i, p * 5) - 0.5) * 20
      );
      puff.scale.set(1.4, 0.55, 1.1);
      cluster.add(puff);
    }

    cluster.position.set(
      (hash2D(i * 13, 2) - 0.5) * 4200,
      270 + hash2D(5, i * 17) * 190,
      (hash2D(9, i * 23) - 0.5) * 4200 - 350
    );
    cloudGroup.add(cluster);
    clouds.push(cluster);
  }

  scene.add(cloudGroup);
  return clouds;
}

export function createWorld(scene) {
  buildWater(scene);
  scene.add(buildTerrainMesh());
  const airportRefs = buildAirport(scene);
  buildCityAndTowns(scene);
  buildForests(scene);
  const clouds = buildClouds(scene);

  return {
    update(dt, elapsed) {
      airportRefs.radarArm.rotation.y += dt * 1.4;
      airportRefs.windsock.rotation.y = Math.sin(elapsed * 2.4) * 0.14;
      for (const cloud of clouds) {
        cloud.position.x += dt * 3.5;
        if (cloud.position.x > 2200) cloud.position.x = -2200;
      }
    },
  };
}
