import { AIRCRAFT_ORDER, AIRCRAFT_SPECS } from './aircraftSpecs.js';
import { renderNavMap } from './mapRenderer.js';
import { AIRPORT_MAP, AIRPORTS } from './worldData.js';

const PITCH_PX_PER_DEG = 2.6;
const BANK_ANGLES = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30];

function buildPitchLadder(container, maxDeg = 30) {
  if (!container) return;
  container.replaceChildren();

  for (let deg = maxDeg; deg >= -maxDeg; deg -= 5) {
    if (deg === 0) continue;
    const isMajor = deg % 10 === 0;
    const rung = document.createElement('div');
    rung.className = `pitch-rung ${isMajor ? 'major' : 'minor'}`;
    rung.style.top = `calc(50% - ${(deg * PITCH_PX_PER_DEG).toFixed(1)}px)`;

    const bar = document.createElement('div');
    bar.className = 'rung-bar';

    if (isMajor) {
      const labelText = deg > 0 ? `+${deg}` : String(deg);
      const leftLabel = document.createElement('span');
      leftLabel.textContent = labelText;
      const rightLabel = document.createElement('span');
      rightLabel.textContent = labelText;
      rung.append(leftLabel, bar, rightLabel);
    } else {
      rung.appendChild(bar);
    }

    container.appendChild(rung);
  }
}

function buildBankScale(svgGroup) {
  if (!svgGroup) return;
  const ns = 'http://www.w3.org/2000/svg';
  svgGroup.replaceChildren();
  const cx = 70;
  const cy = 70;
  const rInnerBase = 53;

  for (const deg of BANK_ANGLES) {
    const isMajor = deg % 10 === 0;
    const rad = ((deg - 90) * Math.PI) / 180;
    const rOuter = deg === 0 ? rInnerBase + 6.5 : isMajor ? rInnerBase + 5.5 : rInnerBase + 3.2;

    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', (cx + Math.cos(rad) * rInnerBase).toFixed(2));
    line.setAttribute('y1', (cy + Math.sin(rad) * rInnerBase).toFixed(2));
    line.setAttribute('x2', (cx + Math.cos(rad) * rOuter).toFixed(2));
    line.setAttribute('y2', (cy + Math.sin(rad) * rOuter).toFixed(2));
    line.setAttribute('stroke-width', isMajor ? '1.35' : '0.85');
    svgGroup.appendChild(line);

    if (Math.abs(deg) === 15 || Math.abs(deg) === 30) {
      const rText = rOuter + 6.5;
      const text = document.createElementNS(ns, 'text');
      text.setAttribute('class', 'bank-tick-label');
      text.setAttribute('x', (cx + Math.cos(rad) * rText).toFixed(2));
      text.setAttribute('y', (cy + Math.sin(rad) * rText + 2.0).toFixed(2));
      text.textContent = String(Math.abs(deg));
      svgGroup.appendChild(text);
    }
  }
}

function buildHangarCards(container, onSelect) {
  if (!container) return new Map();
  container.replaceChildren();
  const cardMap = new Map();

  for (const id of AIRCRAFT_ORDER) {
    const spec = AIRCRAFT_SPECS[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hangar-card';
    btn.dataset.aircraft = id;

    const statEntries = [
      ['SPEED', spec.stats.speed],
      ['MOBILITY', spec.stats.mobility],
      ['WATER OPS', spec.stats.water],
      ['FLAPS', spec.stats.flaps],
    ];

    const statsHtml = statEntries
      .map(
        ([label, val]) => `
        <div class="hangar-stat">
          <span class="hangar-stat-label">${label}</span>
          <div class="hangar-stat-bar">
            <div class="hangar-stat-fill" style="width:${val}%"></div>
          </div>
        </div>`
      )
      .join('');

    btn.innerHTML = `
      <div class="hangar-card-top">
        <span class="hangar-card-name">${spec.name}</span>
        <span class="hangar-card-badge">${spec.badge}</span>
      </div>
      <div class="hangar-card-role">${spec.role}</div>
      <p class="hangar-card-desc">${spec.description}</p>
      <div class="hangar-stats">${statsHtml}</div>
    `;

    btn.addEventListener('click', () => onSelect?.(id));
    container.appendChild(btn);
    cardMap.set(id, btn);
  }

  return cardMap;
}

function buildHangarAirports(container, onSelect) {
  if (!container) return new Map();
  container.replaceChildren();
  const apMap = new Map();

  for (const ap of AIRPORTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hangar-airport-btn';
    btn.dataset.airport = ap.id;
    const elevFt = Math.round(ap.elevation * 3.28084);
    btn.innerHTML = `
      <div class="hangar-ap-main">
        <span class="hangar-ap-code" style="color:${ap.accentHex}">${ap.id} · ${ap.name}</span>
        <span class="hangar-ap-city">${ap.city}</span>
      </div>
      <span class="hangar-ap-rwy">RWY ${ap.runways[0]}<br/>${elevFt} FT</span>
    `;
    btn.addEventListener('click', () => onSelect?.(ap.id));
    container.appendChild(btn);
    apMap.set(ap.id, btn);
  }

  return apMap;
}

export function createHud({
  onHangarClick,
  onMapClick,
  onSelectAircraft,
  onSelectAirport,
  onUsernameChange,
  onLaunchHangar,
  onCameraClick,
  onResetCamClick,
  onMouseModeClick,
  onMouseControlClick,
  onInvertYClick,
  onResetClick,
}) {
  const els = {
    engineLed: document.getElementById('engine-led'),
    airportTag: document.getElementById('airport-tag'),
    mpTag: document.getElementById('mp-tag'),
    annunciators: document.getElementById('annunciators'),
    annFlightMode: document.getElementById('ann-flight-mode'),
    annStall: document.getElementById('ann-stall'),
    annGear: document.getElementById('ann-gear'),
    annBounce: document.getElementById('ann-bounce'),
    annWing: document.getElementById('ann-wing'),
    annGearLock: document.getElementById('ann-gear-lock'),
    annBrakes: document.getElementById('ann-brakes'),
    annCrash: document.getElementById('ann-crash'),
    crashBanner: document.getElementById('crash-banner'),
    crashTitle: document.querySelector('#crash-banner .crash-title'),
    crashReason: document.getElementById('crash-reason'),
    btnCrashReset: document.getElementById('btn-crash-reset'),
    valIas: document.getElementById('val-ias'),
    valAlt: document.getElementById('val-alt'),
    valVs: document.getElementById('val-vs'),
    valHdg: document.getElementById('val-hdg'),
    valRwyDist: document.getElementById('val-rwy-dist'),
    valThrottle: document.getElementById('val-throttle'),
    throttleFill: document.getElementById('throttle-fill'),
    valEngine: document.getElementById('val-engine'),
    valFlaps: document.getElementById('val-flaps'),
    valGear: document.getElementById('val-gear'),
    valRpm: document.getElementById('val-rpm'),
    yokeOverlay: document.getElementById('yoke-overlay'),
    yokeDot: document.getElementById('yoke-dot'),
    horizonBall: document.getElementById('horizon-ball'),
    pitchLadder: document.getElementById('pitch-ladder'),
    bankTicks: document.getElementById('bank-ticks'),
    bankPointer: document.getElementById('bank-pointer'),
    valAttitude: document.getElementById('val-attitude'),
    btnHangar: document.getElementById('btn-hangar'),
    btnMap: document.getElementById('btn-map'),
    btnCamera: document.getElementById('btn-camera'),
    btnResetCam: document.getElementById('btn-reset-cam'),
    btnMouseMode: document.getElementById('btn-mouse-mode'),
    btnMouseControl: document.getElementById('btn-mouse-control'),
    btnInvertY: document.getElementById('btn-invert-y'),
    btnReset: document.getElementById('btn-reset'),
    btnHelp: document.getElementById('btn-help'),
    btnCloseHelp: document.getElementById('btn-close-help'),
    controlsPanel: document.getElementById('controls-panel'),
    minimapCard: document.getElementById('minimap-card'),
    minimapCanvas: document.getElementById('minimap-canvas'),
    minimapFooter: document.getElementById('minimap-footer'),
    hudBottom: document.querySelector('.hud-bottom'),
    hangarOverlay: document.getElementById('hangar-overlay'),
    hangarEyebrow: document.getElementById('hangar-eyebrow'),
    hangarUsername: document.getElementById('hangar-username'),
    hangarMpStatus: document.getElementById('hangar-mp-status'),
    hangarAirports: document.getElementById('hangar-airports'),
    hangarCards: document.getElementById('hangar-cards'),
    btnHangarFly: document.getElementById('btn-hangar-fly'),
  };

  const minimapCtx = els.minimapCanvas?.getContext('2d') || null;
  let currentLadderMax = 30;
  let currentCameraLabel = 'CHASE';
  let isHangarOpen = true;

  buildPitchLadder(els.pitchLadder, currentLadderMax);
  buildBankScale(els.bankTicks);
  const hangarCardMap = buildHangarCards(els.hangarCards, onSelectAircraft);
  const hangarAirportMap = buildHangarAirports(els.hangarAirports, onSelectAirport);

  const savedUsername = (() => {
    try {
      return localStorage.getItem('skybound_username') || '';
    } catch (_) {
      return '';
    }
  })();
  const initialUsername = savedUsername || `Pilot-${Math.floor(100 + Math.random() * 900)}`;
  if (els.hangarUsername) {
    els.hangarUsername.value = initialUsername;
    els.hangarUsername.addEventListener('input', () => {
      const val = els.hangarUsername.value.trim().slice(0, 18) || 'Pilot';
      try {
        localStorage.setItem('skybound_username', val);
      } catch (_) {
        // ignore storage restrictions
      }
      onUsernameChange?.(val);
    });
  }

  function syncBottomVisibility() {
    const hideBottom = isHangarOpen || currentCameraLabel === 'COCKPIT';
    els.hudBottom?.classList.toggle('hidden', hideBottom);
    els.annunciators?.classList.toggle('hidden', isHangarOpen);
    const showMinimap = !isHangarOpen && (currentCameraLabel === 'CHASE' || currentCameraLabel === 'WIDE');
    els.minimapCard?.classList.toggle('hidden', !showMinimap);
  }

  function renderMinimap(state, navTelemetry, remotePlanes = []) {
    if (!minimapCtx || els.minimapCard?.classList.contains('hidden')) return;

    const size = els.minimapCanvas.width;
    const half = size * 0.5;
    const mpp = 22; // ~2.15 km (~1.16 NM) radius
    const rotRad = -((state.headingDeg % 360) * Math.PI) / 180;

    renderNavMap(
      minimapCtx,
      { x: 0, y: 0, w: size, h: size },
      state,
      navTelemetry,
      {
        centerWorldX: state.position.x,
        centerWorldZ: state.position.z,
        metersPerPixel: mpp,
        rotationRad: rotRad,
        showGrid: false,
        showRunwayDetails: true,
        compact: true,
        aircraftSize: 8,
        remotePlanes,
      }
    );

    // Subtle range ring & North indicator on bezel
    minimapCtx.save();
    minimapCtx.strokeStyle = 'rgba(148, 179, 214, 0.28)';
    minimapCtx.lineWidth = 1;
    minimapCtx.beginPath();
    minimapCtx.arc(half, half, half - 14, 0, Math.PI * 2);
    minimapCtx.stroke();

    const northAngle = rotRad - Math.PI / 2;
    const nx = half + Math.cos(northAngle) * (half - 10);
    const ny = half + Math.sin(northAngle) * (half - 10);
    minimapCtx.fillStyle = '#0f172a';
    minimapCtx.beginPath();
    minimapCtx.arc(nx, ny, 7.5, 0, Math.PI * 2);
    minimapCtx.fill();
    minimapCtx.fillStyle = '#ef4444';
    minimapCtx.font = '700 9px Consolas, monospace';
    minimapCtx.textAlign = 'center';
    minimapCtx.textBaseline = 'middle';
    minimapCtx.fillText('N', nx, ny + 0.5);

    // Destination direction bug on bezel if destination lies outside minimap radius
    if (navTelemetry?.hasRoute) {
      const wp = navTelemetry.activeWaypoint;
      const distMeters = Math.hypot(wp.x - state.position.x, wp.z - state.position.z);
      if (distMeters > (half - 18) * mpp) {
        const brgRad = (navTelemetry.bearingDeg * Math.PI) / 180;
        const bugAngle = brgRad + rotRad - Math.PI / 2;
        const bx = half + Math.cos(bugAngle) * (half - 9);
        const by = half + Math.sin(bugAngle) * (half - 9);

        minimapCtx.save();
        minimapCtx.translate(bx, by);
        minimapCtx.rotate(bugAngle + Math.PI / 2);
        minimapCtx.fillStyle = '#38bdf8';
        minimapCtx.beginPath();
        minimapCtx.moveTo(0, -6);
        minimapCtx.lineTo(-4.5, 4);
        minimapCtx.lineTo(4.5, 4);
        minimapCtx.closePath();
        minimapCtx.fill();
        minimapCtx.restore();
      }
    }
    minimapCtx.restore();

    if (els.minimapFooter) {
      if (navTelemetry?.hasRoute) {
        const wp = navTelemetry.activeWaypoint;
        const rwyTxt = navTelemetry.recommendedRunway ? ` R${navTelemetry.recommendedRunway}` : '';
        els.minimapFooter.textContent = `→ ${wp.label} ${navTelemetry.legDistanceNm.toFixed(1)}NM · ${String(navTelemetry.bearingDeg).padStart(3, '0')}°${rwyTxt}`;
      } else {
        els.minimapFooter.textContent = 'NO ROUTE · CLICK FOR [M] MAP';
      }
    }
  }

  function toggleHelp() {
    if (isHangarOpen) return;
    els.controlsPanel.classList.toggle('hidden');
  }

  els.btnHangar.addEventListener('click', () => onHangarClick?.());
  els.btnMap?.addEventListener('click', () => onMapClick?.());
  els.minimapCard?.addEventListener('click', () => onMapClick?.());
  els.btnHangarFly.addEventListener('click', () => onLaunchHangar?.());
  els.btnCamera.addEventListener('click', () => onCameraClick?.());
  els.btnResetCam.addEventListener('click', () => onResetCamClick?.());
  els.btnMouseMode.addEventListener('click', () => onMouseModeClick?.());
  els.btnMouseControl?.addEventListener('click', () => onMouseControlClick?.());
  els.btnInvertY.addEventListener('click', () => onInvertYClick?.());
  els.btnReset.addEventListener('click', () => onResetClick?.());
  els.btnCrashReset.addEventListener('click', () => onResetClick?.());
  els.btnHelp.addEventListener('click', toggleHelp);
  els.btnCloseHelp.addEventListener('click', () => els.controlsPanel.classList.add('hidden'));

  return {
    toggleHelp,
    setHangarOpen(open) {
      isHangarOpen = open;
      els.hangarOverlay.classList.toggle('hidden', !open);
      els.btnHangar.classList.toggle('active', open);
      if (open) {
        els.controlsPanel.classList.add('hidden');
        els.crashBanner.classList.add('hidden');
      }
      syncBottomVisibility();
    },
    setSelectedAircraft(type) {
      for (const [id, card] of hangarCardMap.entries()) {
        card.classList.toggle('selected', id === type);
      }
    },
    setSelectedAirport(airportId) {
      for (const [id, btn] of hangarAirportMap.entries()) {
        btn.classList.toggle('selected', id === airportId);
      }
      const ap = AIRPORT_MAP[airportId];
      if (ap && els.hangarEyebrow) {
        els.hangarEyebrow.textContent = `${ap.id} · ${ap.name.toUpperCase()} · HANGAR BAY`;
      }
    },
    getUsername() {
      const raw = els.hangarUsername?.value.trim() || initialUsername;
      return raw.slice(0, 18) || 'Pilot';
    },
    setMultiplayerStatus({ connected, remoteCount }) {
      const totalPilots = (connected ? 1 : 0) + (remoteCount || 0);
      if (els.hangarMpStatus) {
        els.hangarMpStatus.textContent = connected
          ? `LAN ONLINE · ${totalPilots} PILOT${totalPilots === 1 ? '' : 'S'}`
          : 'SOLO · RUN server.py FOR LAN';
        els.hangarMpStatus.classList.toggle('online', connected);
      }
      if (els.mpTag) {
        els.mpTag.textContent = connected
          ? `LAN · ${totalPilots} ONLINE`
          : 'SOLO';
        els.mpTag.classList.toggle('online', connected);
      }
    },
    setCameraLabel(label) {
      currentCameraLabel = label;
      els.btnCamera.textContent = `CAM: ${label}`;
      els.btnResetCam.classList.toggle('hidden', label !== 'WIDE' && label !== 'COCKPIT');
      syncBottomVisibility();
    },
    setMouseModeLabel(locked) {
      els.btnMouseMode.textContent = locked ? 'MOUSE: LOCKED' : 'MOUSE: FREE';
      els.btnMouseMode.classList.toggle('active', locked);
    },
    setMouseControlLabel(enabled) {
      if (!els.btnMouseControl) return;
      els.btnMouseControl.textContent = enabled ? 'YOKE: ON [X]' : 'YOKE: OFF [X]';
      els.btnMouseControl.classList.toggle('warn', !enabled);
    },
    setInvertYLabel(inverted) {
      els.btnInvertY.textContent = inverted ? 'PITCH: INV' : 'PITCH: NORM';
      els.btnInvertY.classList.toggle('active', inverted);
    },
    setMapOpen(open) {
      els.btnMap?.classList.toggle('active', open);
    },
    update(state, navTelemetry, remotePlanes = []) {
      if (isHangarOpen) return;

      const targetMax = state.maxHudPitchDeg || 30;
      if (targetMax !== currentLadderMax) {
        currentLadderMax = targetMax;
        buildPitchLadder(els.pitchLadder, currentLadderMax);
      }

      els.valIas.textContent = String(state.airspeedKnots);
      els.valAlt.textContent = String(state.altitudeFeet);

      const vsSign = state.verticalSpeedFpm > 0 ? '+' : '';
      els.valVs.textContent = `${vsSign}${state.verticalSpeedFpm}`;

      const hdgStr = String(state.headingDeg).padStart(3, '0');
      els.valHdg.textContent = `${hdgStr}°`;
      if (navTelemetry?.hasRoute) {
        els.valRwyDist.textContent = `${navTelemetry.activeWaypoint.label} ${navTelemetry.legDistanceNm.toFixed(1)} NM`;
        if (els.airportTag) {
          els.airportTag.textContent = `NAV → ${navTelemetry.activeWaypoint.label} · ${navTelemetry.legDistanceNm.toFixed(1)} NM`;
        }
      } else {
        const nearAp = navTelemetry?.nearestAirport;
        const nearNm = navTelemetry ? navTelemetry.nearestDistanceNm : state.runwayDistanceNm;
        els.valRwyDist.textContent = `${nearAp ? nearAp.id : 'RWY'} ${nearNm.toFixed(1)} NM`;
        if (els.airportTag && nearAp) {
          els.airportTag.textContent = `${nearAp.id} · RWY ${nearAp.runways[0]}/${nearAp.runways[1]}`;
        }
      }

      renderMinimap(state, navTelemetry, remotePlanes);

      const thrPct = Math.round(state.throttle * 100);
      els.valThrottle.textContent = `${thrPct}%`;
      els.throttleFill.style.width = `${thrPct}%`;
      els.valRpm.textContent = String(Math.round(state.rpm));

      els.engineLed.classList.toggle('running', state.engineOn);
      els.valEngine.textContent = state.engineOn ? 'ON' : 'OFF';
      els.valEngine.className = `sys-state ${state.engineOn ? 'active' : 'off'}`;

      const flapStep = state.targetFlapAngle;
      const maxFlap = state.flapSteps ? state.flapSteps[state.flapSteps.length - 1] : 35;
      els.valFlaps.textContent =
        flapStep === 0
          ? 'UP 0°'
          : flapStep === maxFlap
            ? `FULL ${flapStep}°`
            : flapStep === 15
              ? 'T/O 15°'
              : `FLAP ${flapStep}°`;
      els.valFlaps.className = `sys-state ${flapStep > 0 ? 'warn' : ''}`;

      const inTransit = Math.abs(state.gearDeploy - (state.gearDown ? 1 : 0)) > 0.03;
      if (inTransit) {
        els.valGear.textContent = 'TRANSIT';
        els.valGear.className = 'sys-state warn';
      } else if (state.gearDown) {
        els.valGear.textContent = 'DOWN';
        els.valGear.className = 'sys-state active';
      } else {
        els.valGear.textContent = 'UP';
        els.valGear.className = 'sys-state off';
      }

      if (state.crashed) {
        els.annFlightMode.textContent = 'DESTROYED';
        els.annFlightMode.classList.remove('airborne');
      } else if (state.sinking) {
        els.annFlightMode.textContent = 'SINKING';
        els.annFlightMode.classList.remove('airborne');
      } else if (state.onWater) {
        els.annFlightMode.textContent = 'ON WATER';
        els.annFlightMode.classList.add('airborne');
      } else if (state.onGround) {
        els.annFlightMode.textContent = state.onPaved ? 'ON RUNWAY' : 'ON TERRAIN';
        els.annFlightMode.classList.remove('airborne');
      } else {
        els.annFlightMode.textContent = `AIRBORNE · ${state.aglFeet} FT AGL`;
        els.annFlightMode.classList.add('airborne');
      }

      const terminal = state.crashed || state.sinking;
      els.annStall.classList.toggle('hidden', !state.stalling || terminal);
      const gearWarning = !terminal && !state.gearDown && !state.onGround && !state.onWater && state.aglFeet < 180;
      els.annGear.classList.toggle('hidden', !gearWarning);
      els.annBounce.classList.toggle('hidden', state.bounceTimer <= 0 || terminal);
      if (state.bounceTimer > 0 && !terminal) {
        els.annBounce.textContent =
          state.bounceLabel.includes('WING') || state.bounceLabel.includes('TAIL') || state.bounceLabel.includes('FIN')
            ? state.bounceLabel
            : `${state.bounceLabel} · -${state.lastBounceFpm} FPM`;
      }

      const anyWingClipped = state.leftWingClipped || state.rightWingClipped;
      const anyTailClipped = state.leftTailClipped || state.rightTailClipped || state.vTailClipped;
      els.annWing.classList.toggle('hidden', (!anyWingClipped && !anyTailClipped) || terminal);
      if (anyWingClipped || anyTailClipped) {
        const parts = [];
        if (state.leftWingClipped && state.rightWingClipped) parts.push('BOTH WINGS');
        else if (state.leftWingClipped) parts.push('L WING');
        else if (state.rightWingClipped) parts.push('R WING');
        if (anyTailClipped) parts.push('TAIL FIN');
        els.annWing.textContent = `${parts.join(' + ')} CLIPPED`;
      }

      els.annGearLock.classList.toggle('hidden', state.gearBlockedTimer <= 0 || terminal);
      els.annBrakes.classList.toggle('hidden', !(state.brakes && state.onGround) || terminal);
      els.annCrash.classList.toggle('hidden', !terminal);
      if (terminal) {
        els.annCrash.textContent = state.sinking ? 'SINKING' : 'CRASHED';
      }

      els.crashBanner.classList.toggle('hidden', !terminal);
      if (terminal) {
        if (els.crashTitle) {
          els.crashTitle.textContent = state.sinking ? 'AIRCRAFT SINKING' : 'AIRCRAFT CRASHED';
        }
        els.crashReason.textContent = state.sinking
          ? state.sinkReason || 'HARD WATER IMPACT'
          : state.crashReason || 'AIRFRAME IMPACT';
      }

      const yokeX = state.rollInput * 59;
      const yokeY = state.pitchInput * 59;
      els.yokeDot.style.transform = `translate(${yokeX.toFixed(1)}px, ${yokeY.toFixed(1)}px)`;

      const maxShift = currentLadderMax * PITCH_PX_PER_DEG + 14;
      const pitchShift = Math.max(-maxShift, Math.min(maxShift, state.pitchDeg * PITCH_PX_PER_DEG));
      els.horizonBall.style.transform = `rotate(${state.rollDeg.toFixed(1)}deg) translateY(${pitchShift.toFixed(1)}px)`;

      if (els.bankPointer) {
        els.bankPointer.setAttribute('transform', `rotate(${(-state.rollDeg).toFixed(1)} 70 70)`);
      }

      const pRound = Math.round(state.pitchDeg);
      const rRound = Math.round(-state.rollDeg);
      const pSign = pRound > 0 ? '+' : '';
      const rDir = rRound > 0 ? 'R' : rRound < 0 ? 'L' : '';
      els.valAttitude.textContent = `P ${pSign}${pRound}° · B ${rDir}${Math.abs(rRound)}°`;
    },
  };
}
