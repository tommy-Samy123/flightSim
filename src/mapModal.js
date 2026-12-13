import { hitTestMapTarget, renderNavMap } from './mapRenderer.js';
import { computeBearingDeg } from './navigation.js';
import { AIRPORTS, WORLD_CENTER_X, WORLD_CENTER_Z } from './worldData.js';

export function createMapModal({ nav, onOpenChange }) {
  const dialog = document.getElementById('map-dialog');
  const canvas = document.getElementById('big-map-canvas');
  const ctx = canvas.getContext('2d');

  const btnClose = document.getElementById('btn-map-close');
  const btnMode = document.getElementById('btn-map-mode');
  const btnReverse = document.getElementById('btn-map-reverse');
  const btnClear = document.getElementById('btn-map-clear');
  const btnCenterPlane = document.getElementById('btn-map-center-plane');
  const btnResetView = document.getElementById('btn-map-reset-view');
  const routeListEl = document.getElementById('map-route-list');
  const routeSummaryEl = document.getElementById('map-route-summary');
  const pilotListEl = document.getElementById('map-pilot-list');
  const pilotCountEl = document.getElementById('map-pilot-count');
  const airportListEl = document.getElementById('map-airport-list');
  const cursorReadoutEl = document.getElementById('map-cursor-readout');

  let viewCenterX = WORLD_CENTER_X;
  let viewCenterZ = WORLD_CENTER_Z;
  let metersPerPixel = 28;
  let lastProjector = null;
  let lastRenderedVersion = -1;
  let lastPilotRefreshAt = 0;
  let lastState = null;
  let lastTelemetry = null;
  let lastRemotePlanes = [];

  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragMoved = false;

  function resetView() {
    viewCenterX = WORLD_CENTER_X + 1800;
    viewCenterZ = WORLD_CENTER_Z + 1200;
    const w = canvas.clientWidth || 720;
    const h = canvas.clientHeight || 520;
    const fitDim = Math.min(w, h);
    metersPerPixel = Math.max(24, Math.round(37000 / Math.max(320, fitDim)));
  }

  function centerOnPlane() {
    if (lastState?.position) {
      viewCenterX = lastState.position.x;
      viewCenterZ = lastState.position.z;
      metersPerPixel = 18;
    }
  }

  function resizeCanvasIfNeeded() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(300, Math.round(rect.width * dpr));
    const targetH = Math.max(240, Math.round(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    return { cssW: rect.width, cssH: rect.height, dpr };
  }

  function syncSidebar(state, telemetry) {
    const mode = nav.getRouteMode();
    btnMode.textContent = mode === 'multi' ? 'MODE: MULTI-LEG' : 'MODE: DIRECT';
    btnMode.classList.toggle('active', mode === 'multi');

    const wps = telemetry?.waypoints || [];
    btnReverse.disabled = wps.length < 2;
    btnClear.disabled = wps.length === 0;

    if (!telemetry?.hasRoute) {
      routeSummaryEl.textContent = 'No route set — click any airport or terrain on the map.';
      routeListEl.innerHTML =
        '<li class="map-route-empty">Select a destination to display navigation line &amp; runway guidance.</li>';
    } else {
      const eteStr = telemetry.eteMinutes ? ` · ETE ${Math.ceil(telemetry.eteMinutes)}m` : '';
      const rwyStr = telemetry.recommendedRunway ? ` · Best RWY ${telemetry.recommendedRunway}` : '';
      routeSummaryEl.textContent = `Total ${telemetry.totalDistanceNm.toFixed(1)} NM · BRG ${String(telemetry.bearingDeg).padStart(3, '0')}°${rwyStr}${eteStr}`;

      routeListEl.replaceChildren();
      wps.forEach((wp, idx) => {
        const li = document.createElement('li');
        li.className = `map-route-item${idx === telemetry.activeIndex ? ' active' : ''}`;

        const info = document.createElement('div');
        info.className = 'map-route-item-info';

        const title = document.createElement('span');
        title.className = 'map-route-item-title';
        title.textContent = `${idx + 1}. ${wp.label} · ${wp.name}`;

        const sub = document.createElement('span');
        sub.className = 'map-route-item-sub';
        if (wp.airport) {
          const rwyAlt = `${wp.airport.runways[0]}/${wp.airport.runways[1]}`;
          sub.textContent = `RWY ${rwyAlt} · ELEV ${Math.round(wp.elevation * 3.28084)} FT`;
        } else {
          sub.textContent = `X ${Math.round(wp.x)}m · Z ${Math.round(wp.z)}m`;
        }
        info.append(title, sub);

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'map-leg-remove';
        rmBtn.textContent = '×';
        rmBtn.title = 'Remove leg';
        rmBtn.addEventListener('click', () => {
          nav.removeWaypoint(idx);
          lastRenderedVersion = -1;
        });

        li.append(info, rmBtn);
        routeListEl.appendChild(li);
      });
    }

    // Update airport directory cards
    airportListEl.replaceChildren();
    const pos = state?.position || { x: 0, z: -350 };
    const activeId = telemetry?.activeWaypoint?.airport?.id || null;

    for (const ap of AIRPORTS) {
      const distNm = Math.hypot(ap.centerX - pos.x, ap.centerZ - pos.z) / 1852;
      const brg = computeBearingDeg(pos.x, pos.z, ap.centerX, ap.centerZ);
      const h1 = String(ap.headingDeg % 360 || 360).padStart(3, '0');
      const h2 = String((ap.headingDeg + 180) % 360 || 360).padStart(3, '0');

      const card = document.createElement('div');
      card.className = `map-airport-card${ap.id === activeId ? ' active' : ''}`;
      card.innerHTML = `
        <div class="map-ap-top">
          <span class="map-ap-icao" style="color:${ap.accentHex}">${ap.id}</span>
          <span class="map-ap-dist">${distNm.toFixed(1)} NM · ${String(brg).padStart(3, '0')}°</span>
        </div>
        <div class="map-ap-name">${ap.name}</div>
        <div class="map-ap-meta">${ap.city} · RWY ${ap.runways[0]}/${ap.runways[1]} (${h1}°/${h2}°) · ${Math.round(ap.elevation * 3.28084)} FT</div>
        <div class="map-ap-actions">
          <button type="button" class="hud-btn map-ap-btn" data-action="direct">SET DEST</button>
          <button type="button" class="hud-btn map-ap-btn" data-action="add">+ ADD LEG</button>
          <button type="button" class="hud-btn map-ap-btn" data-action="focus">CENTER</button>
        </div>
      `;

      card.querySelector('[data-action="direct"]').addEventListener('click', () => {
        nav.setDestinationAirport(ap.id);
        lastRenderedVersion = -1;
      });
      card.querySelector('[data-action="add"]').addEventListener('click', () => {
        nav.addAirportLeg(ap.id);
        lastRenderedVersion = -1;
      });
      card.querySelector('[data-action="focus"]').addEventListener('click', () => {
        viewCenterX = ap.centerX;
        viewCenterZ = ap.centerZ;
        metersPerPixel = 14;
      });

      airportListEl.appendChild(card);
    }
  }

  function syncPilotsList(state, remotePlanes) {
    if (!pilotListEl || !pilotCountEl) return;
    pilotCountEl.textContent = String(remotePlanes.length);
    pilotListEl.replaceChildren();

    if (remotePlanes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'map-route-empty';
      empty.textContent = 'No other LAN pilots airborne yet.';
      pilotListEl.appendChild(empty);
      return;
    }

    const pos = state?.position || { x: 0, z: -350 };
    for (const p of remotePlanes) {
      const distNm = Math.hypot(p.x - pos.x, p.z - pos.z) / 1852;
      const brg = computeBearingDeg(pos.x, pos.z, p.x, p.z);
      const row = document.createElement('div');
      row.className = 'map-pilot-row';

      const info = document.createElement('div');
      info.className = 'map-route-item-info';

      const nameEl = document.createElement('span');
      nameEl.className = 'map-pilot-name';
      nameEl.textContent = `${p.username} · ${p.aircraftType.toUpperCase()}`;

      const metaEl = document.createElement('span');
      metaEl.className = 'map-pilot-meta';
      metaEl.textContent = `${distNm.toFixed(1)} NM (${String(brg).padStart(3, '0')}°) · ${p.altitudeFeet} FT · ${p.airspeedKnots} KTS`;

      info.append(nameEl, metaEl);

      const focusBtn = document.createElement('button');
      focusBtn.type = 'button';
      focusBtn.className = 'hud-btn map-pilot-focus';
      focusBtn.textContent = 'TRACK';
      focusBtn.addEventListener('click', () => {
        viewCenterX = p.x;
        viewCenterZ = p.z;
        metersPerPixel = 14;
      });

      row.append(info, focusBtn);
      pilotListEl.appendChild(row);
    }
  }

  function isOpen() {
    return dialog.open;
  }

  function open() {
    if (dialog.open) return;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    dialog.showModal();
    resetView();
    lastRenderedVersion = -1;
    onOpenChange?.(true);
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
  }

  function toggle() {
    if (dialog.open) close();
    else open();
  }

  dialog.addEventListener('close', () => {
    onOpenChange?.(false);
  });

  // Close when clicking backdrop outside the panel
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });

  btnClose.addEventListener('click', close);
  btnMode.addEventListener('click', () => {
    nav.toggleRouteMode();
    lastRenderedVersion = -1;
  });
  btnReverse.addEventListener('click', () => {
    nav.reverseRoute();
    lastRenderedVersion = -1;
  });
  btnClear.addEventListener('click', () => {
    nav.clearRoute();
    lastRenderedVersion = -1;
  });
  btnCenterPlane?.addEventListener('click', centerOnPlane);
  btnResetView.addEventListener('click', resetView);

  canvas.addEventListener('pointerdown', (e) => {
    isDragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (isDragging) {
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (Math.hypot(dx, dy) > 4) dragMoved = true;
      if (dragMoved) {
        viewCenterX -= dx * metersPerPixel;
        viewCenterZ -= dy * metersPerPixel;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
      }
    }

    if (lastProjector) {
      const hit = hitTestMapTarget(sx, sy, lastProjector, 22);
      if (hit.kind === 'airport') {
        const ap = hit.airport;
        cursorReadoutEl.textContent = `${ap.id} · ${ap.name} · RWY ${ap.runways[0]}/${ap.runways[1]} · Click to select`;
        canvas.style.cursor = 'pointer';
      } else {
        cursorReadoutEl.textContent = `X ${Math.round(hit.x)}m · Z ${Math.round(hit.z)}m · Click to place waypoint · Drag to pan · Scroll to zoom`;
        canvas.style.cursor = isDragging && dragMoved ? 'grabbing' : 'crosshair';
      }
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!isDragging) return;
    isDragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {
      // ignore if already released
    }

    if (!dragMoved && lastProjector) {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const target = hitTestMapTarget(sx, sy, lastProjector, 24);
      nav.handleMapSelection(target);
      lastRenderedVersion = -1;
    }
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.14 : 0.88;
      metersPerPixel = Math.max(5, Math.min(120, metersPerPixel * factor));
    },
    { passive: false }
  );

  function render(state, telemetry, remotePlanes = []) {
    lastState = state;
    lastTelemetry = telemetry;
    lastRemotePlanes = remotePlanes;
    if (!dialog.open) return;

    const { cssW, cssH, dpr } = resizeCanvasIfNeeded();
    ctx.save();
    ctx.scale(dpr, dpr);

    lastProjector = renderNavMap(
      ctx,
      { x: 0, y: 0, w: cssW, h: cssH },
      state,
      telemetry,
      {
        centerWorldX: viewCenterX,
        centerWorldZ: viewCenterZ,
        metersPerPixel,
        rotationRad: 0,
        showGrid: true,
        showRunwayDetails: true,
        compact: false,
        aircraftSize: 12,
        remotePlanes,
      }
    );

    // Compass Rose badge in top-right of big map canvas
    const roseX = cssW - 34;
    const roseY = 34;
    ctx.fillStyle = 'rgba(11, 18, 32, 0.82)';
    ctx.strokeStyle = 'rgba(148, 179, 214, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(roseX, roseY, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(roseX, roseY - 14);
    ctx.lineTo(roseX - 4, roseY - 4);
    ctx.lineTo(roseX + 4, roseY - 4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', roseX, roseY + 6);

    ctx.restore();

    const currentVer = nav.getVersion();
    const now = performance.now();
    if (lastRenderedVersion !== currentVer) {
      lastRenderedVersion = currentVer;
      syncSidebar(lastState, lastTelemetry);
      syncPilotsList(lastState, lastRemotePlanes);
      lastPilotRefreshAt = now;
    } else if (now - lastPilotRefreshAt > 400) {
      syncPilotsList(lastState, lastRemotePlanes);
      lastPilotRefreshAt = now;
    }
  }

  return {
    isOpen,
    open,
    close,
    toggle,
    render,
  };
}
