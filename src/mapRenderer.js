import {
  airportLocalToWorld,
  AIRPORTS,
  CITY_DISTRICTS,
  getTerrainBiomeColor,
  getTerrainHeight,
  WATER_LEVEL,
  WORLD_CENTER_X,
  WORLD_CENTER_Z,
  WORLD_HALF_SIZE,
  WORLD_SIZE,
} from './worldData.js';

let cachedTerrainCanvas = null;
const TERRAIN_TEX_RES = 768;

export function getTerrainMapCanvas() {
  if (cachedTerrainCanvas) return cachedTerrainCanvas;

  const canvas = document.createElement('canvas');
  canvas.width = TERRAIN_TEX_RES;
  canvas.height = TERRAIN_TEX_RES;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(TERRAIN_TEX_RES, TERRAIN_TEX_RES);
  const data = img.data;

  const stepMeters = WORLD_SIZE / TERRAIN_TEX_RES;

  for (let py = 0; py < TERRAIN_TEX_RES; py += 1) {
    const wz = WORLD_CENTER_Z - WORLD_HALF_SIZE + (py + 0.5) * stepMeters;
    for (let px = 0; px < TERRAIN_TEX_RES; px += 1) {
      const wx = WORLD_CENTER_X - WORLD_HALF_SIZE + (px + 0.5) * stepMeters;
      const h = getTerrainHeight(wx, wz);
      const idx = (py * TERRAIN_TEX_RES + px) * 4;

      if (h < WATER_LEVEL) {
        const depth = Math.min(1, (WATER_LEVEL - h) / 11);
        data[idx] = Math.round(28 - depth * 15);
        data[idx + 1] = Math.round(108 - depth * 45);
        data[idx + 2] = Math.round(166 - depth * 48);
        data[idx + 3] = 255;
      } else {
        const [br, bg, bb] = getTerrainBiomeColor(wx, wz, h);
        // Subtle hillshade from NW
        const hx = getTerrainHeight(wx + 60, wz);
        const hz = getTerrainHeight(wx, wz + 60);
        const slope = Math.max(-0.22, Math.min(0.22, ((h - hx) + (h - hz)) * 0.0045));
        const shade = 0.86 + slope;

        data[idx] = Math.max(0, Math.min(255, Math.round(br * 255 * shade)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(bg * 255 * shade)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.round(bb * 255 * shade)));
        data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);

  // Subtle urban footprint shading for the 3 cities
  for (const d of CITY_DISTRICTS) {
    const sx = ((d.cx - (WORLD_CENTER_X - WORLD_HALF_SIZE)) / WORLD_SIZE) * TERRAIN_TEX_RES;
    const sy = ((d.cz - (WORLD_CENTER_Z - WORLD_HALF_SIZE)) / WORLD_SIZE) * TERRAIN_TEX_RES;
    const rx = (d.radiusX / WORLD_SIZE) * TERRAIN_TEX_RES;
    const ry = (d.radiusZ / WORLD_SIZE) * TERRAIN_TEX_RES;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle =
      d.theme === 'vertex'
        ? 'rgba(245, 158, 11, 0.28)'
        : d.theme === 'crescent'
          ? 'rgba(45, 212, 191, 0.25)'
          : d.theme === 'azure'
            ? 'rgba(244, 63, 94, 0.26)'
            : 'rgba(203, 213, 225, 0.26)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  cachedTerrainCanvas = canvas;
  return canvas;
}

export function createMapProjector({
  cx,
  cy,
  centerWorldX,
  centerWorldZ,
  metersPerPixel,
  rotationRad = 0,
}) {
  const cosR = Math.cos(rotationRad);
  const sinR = Math.sin(rotationRad);

  function worldToScreen(wx, wz) {
    const dx = (wx - centerWorldX) / metersPerPixel;
    const dz = (wz - centerWorldZ) / metersPerPixel;
    return {
      x: cx + dx * cosR - dz * sinR,
      y: cy + dx * sinR + dz * cosR,
    };
  }

  function screenToWorld(sx, sy) {
    const rx = sx - cx;
    const ry = sy - cy;
    const dx = rx * cosR + ry * sinR;
    const dz = -rx * sinR + ry * cosR;
    return {
      x: centerWorldX + dx * metersPerPixel,
      z: centerWorldZ + dz * metersPerPixel,
    };
  }

  return { worldToScreen, screenToWorld, metersPerPixel, rotationRad };
}

function drawTerrainLayer(ctx, rect, projector, centerWorldX, centerWorldZ) {
  const terrainCanvas = getTerrainMapCanvas();
  const { x: rx, y: ry, w: rw, h: rh } = rect;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  // Deep water background outside world edge
  ctx.fillStyle = '#0c2d48';
  ctx.fillRect(rx, ry, rw, rh);

  const pxSize = WORLD_SIZE / projector.metersPerPixel;
  const worldLeft = WORLD_CENTER_X - WORLD_HALF_SIZE;
  const worldTop = WORLD_CENTER_Z - WORLD_HALF_SIZE;

  const mapCx = rx + rw * 0.5;
  const mapCy = ry + rh * 0.5;
  ctx.translate(mapCx, mapCy);
  ctx.rotate(projector.rotationRad);

  const offsetX = (worldLeft - centerWorldX) / projector.metersPerPixel;
  const offsetY = (worldTop - centerWorldZ) / projector.metersPerPixel;
  ctx.drawImage(terrainCanvas, offsetX, offsetY, pxSize, pxSize);

  ctx.restore();
}

function drawGrid(ctx, rect, projector, stepMeters = 2000) {
  const { x: rx, y: ry, w: rw, h: rh } = rect;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;

  const minX = WORLD_CENTER_X - WORLD_HALF_SIZE;
  const maxX = WORLD_CENTER_X + WORLD_HALF_SIZE;
  const minZ = WORLD_CENTER_Z - WORLD_HALF_SIZE;
  const maxZ = WORLD_CENTER_Z + WORLD_HALF_SIZE;

  for (let gx = Math.ceil(minX / stepMeters) * stepMeters; gx <= maxX; gx += stepMeters) {
    const p1 = projector.worldToScreen(gx, minZ);
    const p2 = projector.worldToScreen(gx, maxZ);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  for (let gz = Math.ceil(minZ / stepMeters) * stepMeters; gz <= maxZ; gz += stepMeters) {
    const p1 = projector.worldToScreen(minX, gz);
    const p2 = projector.worldToScreen(maxX, gz);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAirportRunway(ctx, airport, projector, { isTarget, isFinal, showDetails, compact }) {
  const halfLen = airport.length * 0.5;
  const endA = airportLocalToWorld(airport, 0, halfLen);   // Primary threshold (e.g. 36, 06, 11)
  const endB = airportLocalToWorld(airport, 0, -halfLen);  // Reciprocal threshold (e.g. 18, 24, 29)

  const pA = projector.worldToScreen(endA.x, endA.z);
  const pB = projector.worldToScreen(endB.x, endB.z);
  const pC = projector.worldToScreen(airport.centerX, airport.centerZ);

  const dx = pB.x - pA.x;
  const dy = pB.y - pA.y;
  const lenPx = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);

  // Extended approach centerline dashes for clear runway orientation visibility
  const extLen = Math.max(22, lenPx * 0.65);
  const ux = lenPx > 0.01 ? dx / lenPx : 0;
  const uy = lenPx > 0.01 ? dy / lenPx : -1;

  ctx.save();
  ctx.strokeStyle = isTarget ? 'rgba(56, 189, 248, 0.7)' : 'rgba(248, 250, 252, 0.42)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(pA.x - ux * extLen, pA.y - uy * extLen);
  ctx.lineTo(pA.x, pA.y);
  ctx.moveTo(pB.x, pB.y);
  ctx.lineTo(pB.x + ux * extLen, pB.y + uy * extLen);
  ctx.stroke();
  ctx.setLineDash([]);

  // Target airport highlight halo
  const haloR = Math.max(15, lenPx * 0.55 + 6);
  if (isTarget || isFinal) {
    ctx.beginPath();
    ctx.arc(pC.x, pC.y, haloR, 0, Math.PI * 2);
    ctx.strokeStyle = isTarget ? '#38bdf8' : '#f59e0b';
    ctx.lineWidth = isTarget ? 2.2 : 1.6;
    ctx.stroke();
    ctx.fillStyle = isTarget ? 'rgba(56, 189, 248, 0.14)' : 'rgba(245, 158, 11, 0.1)';
    ctx.fill();
  }

  // Runway strip rotated to exact orientation
  const displayLen = Math.max(22, lenPx);
  const displayWidth = Math.max(compact ? 5.5 : 7, (airport.width / projector.metersPerPixel) * 2.1);

  ctx.save();
  ctx.translate(pC.x, pC.y);
  ctx.rotate(angle);

  // Outer dark casing
  ctx.fillStyle = '#090d16';
  ctx.fillRect(-displayLen * 0.5 - 1.5, -displayWidth * 0.5 - 1.5, displayLen + 3, displayWidth + 3);

  // Paved runway surface
  ctx.fillStyle = isTarget ? '#38bdf8' : '#e2e8f0';
  ctx.fillRect(-displayLen * 0.5, -displayWidth * 0.5, displayLen, displayWidth);

  // Centerline & threshold bars
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = Math.max(1.2, displayWidth * 0.18);
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(-displayLen * 0.42, 0);
  ctx.lineTo(displayLen * 0.42, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  // Threshold ticks at both ends
  ctx.fillStyle = isTarget ? '#f8fafc' : airport.accentHex;
  ctx.fillRect(-displayLen * 0.5, -displayWidth * 0.5, 2.5, displayWidth);
  ctx.fillRect(displayLen * 0.5 - 2.5, -displayWidth * 0.5, 2.5, displayWidth);
  ctx.restore();

  // Runway designator numbers at both ends (orientation labels)
  if (showDetails || lenPx >= 26) {
    ctx.font = compact ? '700 9px Consolas, monospace' : '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelOffset = Math.max(13, displayLen * 0.5 + 10);
    const ax = pC.x - ux * labelOffset;
    const ay = pC.y - uy * labelOffset;
    const bx = pC.x + ux * labelOffset;
    const by = pC.y + uy * labelOffset;

    ctx.fillStyle = 'rgba(11, 18, 32, 0.85)';
    ctx.fillRect(ax - 9, ay - 6, 18, 12);
    ctx.fillRect(bx - 9, by - 6, 18, 12);

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(airport.runways[0], ax, ay);
    ctx.fillText(airport.runways[1], bx, by);
  }

  // Airport ICAO label badge
  const badgeY = pC.y - Math.max(16, displayLen * 0.35 + 10);
  const badgeFont = compact ? '700 10px Consolas, monospace' : '700 11px Consolas, monospace';
  ctx.font = badgeFont;
  const textW = ctx.measureText(airport.id).width;
  const boxW = textW + 10;
  const boxH = compact ? 15 : 17;

  ctx.fillStyle = isTarget ? 'rgba(14, 116, 144, 0.94)' : 'rgba(15, 23, 42, 0.88)';
  ctx.strokeStyle = isTarget ? '#7dd3fc' : airport.accentHex;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(pC.x - boxW * 0.5, badgeY - boxH * 0.5, boxW, boxH, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(airport.id, pC.x, badgeY + 0.5);

  ctx.restore();
}

function drawRouteLayer(ctx, rect, projector, aircraftPos, navTelemetry) {
  if (!navTelemetry || !navTelemetry.hasRoute) return;
  const { waypoints, activeIndex } = navTelemetry;
  if (!waypoints || waypoints.length === 0) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();

  const pStart = projector.worldToScreen(aircraftPos.x, aircraftPos.z);
  const pActive = projector.worldToScreen(waypoints[activeIndex].x, waypoints[activeIndex].z);

  // Active navigation line (glow + core)
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(pStart.x, pStart.y);
  ctx.lineTo(pActive.x, pActive.y);
  ctx.stroke();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(pStart.x, pStart.y);
  ctx.lineTo(pActive.x, pActive.y);
  ctx.stroke();

  // Remaining route legs
  if (activeIndex < waypoints.length - 1) {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(pActive.x, pActive.y);
    for (let i = activeIndex + 1; i < waypoints.length; i += 1) {
      const pNext = projector.worldToScreen(waypoints[i].x, waypoints[i].z);
      ctx.lineTo(pNext.x, pNext.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Waypoint markers & sequence badges
  for (let i = activeIndex; i < waypoints.length; i += 1) {
    const wp = waypoints[i];
    const p = projector.worldToScreen(wp.x, wp.z);
    const isAct = i === activeIndex;

    if (wp.type === 'custom') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = isAct ? '#38bdf8' : '#f59e0b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-5, -5, 10, 10);
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();

      ctx.font = '700 10px Consolas, monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'left';
      ctx.fillText(wp.label, p.x + 8, p.y + 3);
    }

    if (waypoints.length > 1) {
      const numX = p.x + 13;
      const numY = p.y + 11;
      ctx.beginPath();
      ctx.arc(numX, numY, 7, 0, Math.PI * 2);
      ctx.fillStyle = isAct ? '#0284c7' : '#b45309';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 9px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), numX, numY + 0.5);
    }
  }

  ctx.restore();
}

function drawAircraftShape(ctx, projector, { x, z, headingDeg, aircraftType }, { size = 10, fillColor, strokeColor = '#0f172a' } = {}) {
  const pos = projector.worldToScreen(x, z);
  const rotRad = ((headingDeg % 360) * Math.PI) / 180 + projector.rotationRad;

  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(rotRad);

  if (aircraftType === 'roadster') {
    // Sleek Tesla navigation chevron
    ctx.fillStyle = fillColor || '#38bdf8';
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.15);
    ctx.lineTo(size * 0.85, size * 0.9);
    ctx.lineTo(0, size * 0.45);
    ctx.lineTo(-size * 0.85, size * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Aircraft silhouette
    ctx.fillStyle = fillColor || '#f8fafc';
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.15);
    ctx.lineTo(size * 0.22, -size * 0.25);
    ctx.lineTo(size * 1.05, size * 0.15);
    ctx.lineTo(size * 1.05, size * 0.38);
    ctx.lineTo(size * 0.2, size * 0.18);
    ctx.lineTo(size * 0.18, size * 0.72);
    ctx.lineTo(size * 0.52, size * 0.96);
    ctx.lineTo(size * 0.52, size * 1.12);
    ctx.lineTo(0, size * 0.95);
    ctx.lineTo(-size * 0.52, size * 1.12);
    ctx.lineTo(-size * 0.52, size * 0.96);
    ctx.lineTo(-size * 0.18, size * 0.72);
    ctx.lineTo(-size * 0.2, size * 0.18);
    ctx.lineTo(-size * 1.05, size * 0.38);
    ctx.lineTo(-size * 1.05, size * 0.15);
    ctx.lineTo(-size * 0.22, -size * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
  return pos;
}

function drawRemotePlanes(ctx, projector, remotePlanes, { size = 9, compact = false } = {}) {
  if (!remotePlanes || remotePlanes.length === 0) return;

  for (const plane of remotePlanes) {
    const pos = drawAircraftShape(ctx, projector, plane, {
      size: Math.max(7, size * 0.9),
      fillColor: plane.crashed ? '#ef4444' : '#fb923c',
      strokeColor: '#0f172a',
    });

    // Subtle radar tracking ring around remote plane
    ctx.save();
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, size + 5, 0, Math.PI * 2);
    ctx.strokeStyle = plane.crashed ? 'rgba(239, 68, 68, 0.6)' : 'rgba(251, 146, 60, 0.55)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Callsign badge
    const altStr = !compact ? ` · ${Math.round(plane.altitudeFeet)}ft` : '';
    const label = `${plane.username}${altStr}`;
    ctx.font = compact ? '700 9px Consolas, monospace' : '700 10px Consolas, monospace';
    const textW = ctx.measureText(label).width;
    const boxW = textW + 8;
    const boxH = compact ? 13 : 15;
    const bx = pos.x - boxW * 0.5;
    const by = pos.y + size + 7;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fed7aa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, pos.x, by + boxH * 0.5 + 0.5);
    ctx.restore();
  }
}

export function renderNavMap(ctx, rect, state, navTelemetry, options = {}) {
  const {
    centerWorldX = WORLD_CENTER_X,
    centerWorldZ = WORLD_CENTER_Z,
    metersPerPixel = 45,
    rotationRad = 0,
    showGrid = true,
    showRunwayDetails = true,
    compact = false,
    aircraftSize = 10,
    remotePlanes = [],
  } = options;

  const projector = createMapProjector({
    cx: rect.x + rect.w * 0.5,
    cy: rect.y + rect.h * 0.5,
    centerWorldX,
    centerWorldZ,
    metersPerPixel,
    rotationRad,
  });

  drawTerrainLayer(ctx, rect, projector, centerWorldX, centerWorldZ);
  if (showGrid) {
    drawGrid(ctx, rect, projector, metersPerPixel < 25 ? 2000 : 5000);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();

  // Route line underneath airport markers
  drawRouteLayer(ctx, rect, projector, state.position, navTelemetry);

  const activeId = navTelemetry?.activeWaypoint?.airport?.id || null;
  const finalId = navTelemetry?.finalDestination?.airport?.id || null;
  for (const airport of AIRPORTS) {
    drawAirportRunway(ctx, airport, projector, {
      isTarget: airport.id === activeId,
      isFinal: airport.id === finalId,
      showDetails: showRunwayDetails,
      compact,
    });
  }

  drawRemotePlanes(ctx, projector, remotePlanes, { size: aircraftSize, compact });

  drawAircraftShape(
    ctx,
    projector,
    {
      x: state.position.x,
      z: state.position.z,
      headingDeg: state.headingDeg,
      aircraftType: state.aircraftType,
    },
    { size: aircraftSize }
  );
  ctx.restore();

  return projector;
}

export function hitTestMapTarget(sx, sy, projector, airportHitRadiusPx = 22) {
  let closestAp = null;
  let closestDist = airportHitRadiusPx;
  for (const airport of AIRPORTS) {
    const p = projector.worldToScreen(airport.centerX, airport.centerZ);
    const d = Math.hypot(sx - p.x, sy - p.y);
    if (d <= closestDist) {
      closestDist = d;
      closestAp = airport;
    }
  }
  if (closestAp) {
    return { kind: 'airport', airport: closestAp };
  }
  const worldPt = projector.screenToWorld(sx, sy);
  return { kind: 'point', x: worldPt.x, z: worldPt.z };
}
