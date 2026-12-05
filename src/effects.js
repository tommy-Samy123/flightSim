import * as THREE from 'three';
import { createDetachedTailMesh, createDetachedWingMesh } from './aircraft.js';
import { getTerrainHeight } from './world.js';

export function createEffectsManager(scene) {
  const fxGroup = new THREE.Group();
  scene.add(fxGroup);

  const detachedWings = [];
  const debrisChunks = [];
  const particles = [];
  const smokeEmitters = [];

  // Shared geometries for debris & particles
  const puffGeo = new THREE.DodecahedronGeometry(1, 0);
  const shardGeo = new THREE.BoxGeometry(1, 1, 1);

  const debrisColors = [0xf8fafc, 0x0284c7, 0x1e293b, 0x334155, 0x94a3b8];

  function spawnSmokePuff(pos, vel, startScale, endScale, life, colorHex, startOpacity = 0.85) {
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex === 0xfef08a || colorHex === 0xf97316 ? colorHex : 0x000000,
      emissiveIntensity: colorHex === 0xfef08a ? 1.8 : colorHex === 0xf97316 ? 1.1 : 0,
      flatShading: true,
      roughness: 0.9,
      transparent: true,
      opacity: startOpacity,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(puffGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(startScale);
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    fxGroup.add(mesh);

    particles.push({
      mesh,
      vel: vel.clone(),
      age: 0,
      life,
      startScale,
      endScale,
      startOpacity,
    });
  }

  function spawnDetachedAssembly(mesh, worldPos, worldQuat, aircraftVel, sideHint) {
    mesh.position.copy(worldPos);
    mesh.quaternion.copy(worldQuat);
    fxGroup.add(mesh);

    const vel = aircraftVel.clone();
    vel.x += sideHint * (2.2 + Math.random() * 1.8);
    vel.y = Math.max(2.0, vel.y * 0.4 + 3.4);

    const angVel = new THREE.Vector3(
      (Math.random() - 0.5) * 4.5,
      sideHint * (1.8 + Math.random() * 2.2),
      -sideHint * (2.4 + Math.random() * 2.4)
    );

    detachedWings.push({
      mesh,
      vel,
      angVel,
      settled: false,
    });

    for (let i = 0; i < 8; i += 1) {
      const pVel = new THREE.Vector3(
        (Math.random() - 0.5) * 8 + aircraftVel.x * 0.3,
        1.5 + Math.random() * 4.5,
        (Math.random() - 0.5) * 8 + aircraftVel.z * 0.3
      );
      const color = i < 3 ? 0xf97316 : 0x475569;
      spawnSmokePuff(worldPos, pVel, 0.32, 1.3, 0.85 + Math.random() * 0.55, color, 0.8);
    }
  }

  function spawnWingClip(side, worldPos, worldQuat, aircraftVel, aircraftType = 'cessna') {
    spawnDetachedAssembly(createDetachedWingMesh(side, aircraftType), worldPos, worldQuat, aircraftVel, side);
  }

  function spawnTailClip(part, worldPos, worldQuat, aircraftVel, aircraftType = 'cessna') {
    const sideHint = part === 'leftHStab' ? -1 : part === 'rightHStab' ? 1 : 0.4;
    spawnDetachedAssembly(createDetachedTailMesh(part, aircraftType), worldPos, worldQuat, aircraftVel, sideHint);
  }

  function spawnWaterSplash(worldPos, aircraftVel, heavy = false) {
    const origin = new THREE.Vector3(worldPos.x, -2.9, worldPos.z);
    const count = heavy ? 22 : 12;
    const speedScale = heavy ? 11 : 6.5;

    for (let i = 0; i < count; i += 1) {
      const pVel = new THREE.Vector3(
        aircraftVel.x * 0.28 + (Math.random() - 0.5) * speedScale,
        (heavy ? 3.5 : 1.8) + Math.random() * (heavy ? 7.5 : 4.2),
        aircraftVel.z * 0.28 + (Math.random() - 0.5) * speedScale
      );
      const color = i % 3 === 0 ? 0xe0f2fe : 0xbae6fd;
      spawnSmokePuff(
        origin,
        pVel,
        heavy ? 0.6 : 0.4,
        heavy ? 3.2 : 1.9,
        heavy ? 1.5 : 0.9,
        color,
        0.78
      );
    }

    if (heavy) {
      smokeEmitters.push({
        pos: new THREE.Vector3(worldPos.x, -2.95, worldPos.z),
        elapsed: 0,
        duration: 10,
        spawnAccum: 0,
        isWaterFoam: true,
      });
    }
  }

  function spawnWaterSpray(worldPos, aircraftVel) {
    const origin = new THREE.Vector3(
      worldPos.x + (Math.random() - 0.5) * 1.1,
      -2.92,
      worldPos.z + (Math.random() - 0.5) * 1.1
    );
    const pVel = new THREE.Vector3(
      aircraftVel.x * 0.15 + (Math.random() - 0.5) * 2.5,
      1.0 + Math.random() * 1.8,
      aircraftVel.z * 0.15 + (Math.random() - 0.5) * 2.5
    );
    spawnSmokePuff(origin, pVel, 0.26, 1.15, 0.55, 0xe0f2fe, 0.55);
  }

  function spawnExplosion(worldPos, aircraftVel) {
    const groundY = Math.max(getTerrainHeight(worldPos.x, worldPos.z), -3.0);
    const origin = worldPos.clone();
    origin.y = Math.max(origin.y, groundY + 0.45);

    // Core bright flash + fireballs
    spawnSmokePuff(origin, new THREE.Vector3(0, 1.8, 0), 1.2, 6.2, 0.55, 0xfef08a, 0.95);
    for (let i = 0; i < 16; i += 1) {
      const pVel = new THREE.Vector3(
        (Math.random() - 0.5) * 14 + aircraftVel.x * 0.2,
        2.5 + Math.random() * 10,
        (Math.random() - 0.5) * 14 + aircraftVel.z * 0.2
      );
      const color = i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xf97316 : 0xef4444;
      spawnSmokePuff(origin, pVel, 0.7 + Math.random() * 0.6, 3.2 + Math.random() * 2.4, 0.7 + Math.random() * 0.7, color, 0.9);
    }

    // Thick black/grey blast smoke
    for (let i = 0; i < 18; i += 1) {
      const pVel = new THREE.Vector3(
        (Math.random() - 0.5) * 10 + aircraftVel.x * 0.15,
        3.0 + Math.random() * 8.5,
        (Math.random() - 0.5) * 10 + aircraftVel.z * 0.15
      );
      const color = i % 2 === 0 ? 0x1e293b : 0x334155;
      spawnSmokePuff(origin, pVel, 0.9, 4.4 + Math.random() * 2.5, 1.8 + Math.random() * 1.4, color, 0.82);
    }

    // Tumbling aircraft wreckage chunks
    for (let i = 0; i < 20; i += 1) {
      const mat = new THREE.MeshStandardMaterial({
        color: debrisColors[i % debrisColors.length],
        flatShading: true,
        roughness: 0.7,
        metalness: 0.25,
      });
      const mesh = new THREE.Mesh(shardGeo, mat);
      mesh.position.copy(origin);
      mesh.scale.set(
        0.25 + Math.random() * 0.95,
        0.1 + Math.random() * 0.35,
        0.3 + Math.random() * 1.15
      );
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      mesh.castShadow = true;
      fxGroup.add(mesh);

      const dVel = new THREE.Vector3(
        aircraftVel.x * 0.35 + (Math.random() - 0.5) * 18,
        5.0 + Math.random() * 13.0,
        aircraftVel.z * 0.35 + (Math.random() - 0.5) * 18
      );
      const angVel = new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12
      );

      debrisChunks.push({
        mesh,
        vel: dVel,
        angVel,
        settled: false,
      });
    }

    // Lingering wreck smoke plume
    smokeEmitters.push({
      pos: new THREE.Vector3(origin.x, groundY + 0.35, origin.z),
      elapsed: 0,
      duration: 14,
      spawnAccum: 0,
    });
  }

  function updateBodyWithGround(item, dt, clearance, restitution, drag) {
    if (item.settled) return;

    item.vel.y -= 9.81 * dt;
    item.mesh.position.addScaledVector(item.vel, dt);

    const rotSpeed = item.angVel.length();
    if (rotSpeed > 0.001) {
      item.mesh.rotateOnWorldAxis(item.angVel.clone().divideScalar(rotSpeed), rotSpeed * dt);
    }

    const groundY = Math.max(getTerrainHeight(item.mesh.position.x, item.mesh.position.z), -3.0);
    if (item.mesh.position.y <= groundY + clearance) {
      item.mesh.position.y = groundY + clearance;
      if (item.vel.y < -1.2) {
        item.vel.y = -item.vel.y * restitution;
        item.vel.x *= drag;
        item.vel.z *= drag;
        item.angVel.multiplyScalar(0.55);
      } else {
        item.vel.y = 0;
        item.vel.x *= Math.exp(-5.0 * dt);
        item.vel.z *= Math.exp(-5.0 * dt);
        item.angVel.multiplyScalar(Math.exp(-6.0 * dt));
        if (item.vel.lengthSq() < 0.04 && item.angVel.lengthSq() < 0.04) {
          item.settled = true;
        }
      }
    }
  }

  function update(dt) {
    for (let i = 0; i < detachedWings.length; i += 1) {
      updateBodyWithGround(detachedWings[i], dt, 0.32, 0.25, 0.55);
    }

    for (let i = 0; i < debrisChunks.length; i += 1) {
      updateBodyWithGround(debrisChunks[i], dt, 0.14, 0.34, 0.65);
    }

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        fxGroup.remove(p.mesh);
        p.mesh.material.dispose();
        particles.splice(i, 1);
        continue;
      }
      const t = p.age / p.life;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.exp(-1.8 * dt));
      p.vel.y += 1.4 * dt; // Buoyancy
      const scale = p.startScale + (p.endScale - p.startScale) * Math.sqrt(t);
      p.mesh.scale.setScalar(scale);
      p.mesh.material.opacity = p.startOpacity * (1 - t);
    }

    for (let i = smokeEmitters.length - 1; i >= 0; i -= 1) {
      const em = smokeEmitters[i];
      em.elapsed += dt;
      if (em.elapsed >= em.duration) {
        smokeEmitters.splice(i, 1);
        continue;
      }
      em.spawnAccum += dt;
      if (em.spawnAccum >= 0.14) {
        em.spawnAccum = 0;
        const fade = 1 - em.elapsed / em.duration;
        if (em.isWaterFoam) {
          const foamPos = new THREE.Vector3(
            em.pos.x + (Math.random() - 0.5) * 2.2,
            em.pos.y,
            em.pos.z + (Math.random() - 0.5) * 2.2
          );
          const pVel = new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.8 + Math.random() * 0.9, (Math.random() - 0.5) * 1.2);
          spawnSmokePuff(foamPos, pVel, 0.35, 1.6, 1.4, 0xe0f2fe, 0.5 * fade);
        } else {
          const pVel = new THREE.Vector3(
            1.2 + (Math.random() - 0.5) * 1.4,
            3.2 + Math.random() * 2.0,
            (Math.random() - 0.5) * 1.4
          );
          const color = em.elapsed < 3.5 && Math.random() < 0.25 ? 0xf97316 : 0x1e293b;
          spawnSmokePuff(em.pos, pVel, 0.55, 3.6, 2.4, color, 0.62 * fade);
        }
      }
    }
  }

  function clear() {
    while (fxGroup.children.length > 0) {
      const child = fxGroup.children[0];
      fxGroup.remove(child);
    }
    for (const p of particles) {
      p.mesh.material.dispose();
    }
    for (const d of debrisChunks) {
      d.mesh.material.dispose();
    }
    detachedWings.length = 0;
    debrisChunks.length = 0;
    particles.length = 0;
    smokeEmitters.length = 0;
  }

  return {
    spawnWingClip,
    spawnTailClip,
    spawnWaterSplash,
    spawnWaterSpray,
    spawnExplosion,
    update,
    clear,
  };
}
