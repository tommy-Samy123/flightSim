import { AIRPORTS, AIRPORT_MAP, getNearestAirport } from './worldData.js';

export function computeBearingDeg(fromX, fromZ, toX, toZ) {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  // Heading 360/0 is -Z, 90 is +X
  let deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  deg = ((deg % 360) + 360) % 360;
  const rounded = Math.round(deg);
  return rounded === 0 ? 360 : rounded;
}

function getBestApproachRunway(airport, approachBearingDeg) {
  if (!airport) return null;
  const h1 = airport.headingDeg % 360;
  const h2 = (h1 + 180) % 360;
  const diff1 = Math.abs((((approachBearingDeg - h1) % 360) + 540) % 360 - 180);
  const diff2 = Math.abs((((approachBearingDeg - h2) % 360) + 540) % 360 - 180);
  return diff1 <= diff2 ? airport.runways[0] : airport.runways[1];
}

export function createNavigationManager() {
  let waypoints = [];
  let activeIndex = 0;
  let routeMode = 'direct'; // 'direct' | 'multi'
  let customCounter = 1;
  let version = 1;

  function makeAirportWaypoint(airport) {
    return {
      id: airport.id,
      type: 'airport',
      label: airport.id,
      name: airport.name,
      city: airport.city,
      x: airport.centerX,
      z: airport.centerZ,
      elevation: airport.elevation,
      airport,
    };
  }

  function makeCustomWaypoint(x, z) {
    const idx = customCounter;
    customCounter += 1;
    return {
      id: `WPT-${idx}`,
      type: 'custom',
      label: `WPT ${idx}`,
      name: `Custom Waypoint ${idx}`,
      city: 'Airspace Fix',
      x,
      z,
      elevation: 0,
      airport: null,
    };
  }

  function setDestinationAirport(airportId) {
    const airport = AIRPORT_MAP[airportId];
    if (!airport) return false;
    waypoints = [makeAirportWaypoint(airport)];
    activeIndex = 0;
    version += 1;
    return true;
  }

  function addAirportLeg(airportId) {
    const airport = AIRPORT_MAP[airportId];
    if (!airport) return false;
    const last = waypoints[waypoints.length - 1];
    if (last && last.type === 'airport' && last.id === airport.id) {
      return false;
    }
    waypoints.push(makeAirportWaypoint(airport));
    if (activeIndex >= waypoints.length) activeIndex = waypoints.length - 1;
    version += 1;
    return true;
  }

  function handleMapSelection(target) {
    if (!target) return;
    if (target.kind === 'airport') {
      if (routeMode === 'multi') {
        addAirportLeg(target.airport.id);
      } else {
        setDestinationAirport(target.airport.id);
      }
    } else if (target.kind === 'point') {
      const wpt = makeCustomWaypoint(target.x, target.z);
      if (routeMode === 'multi') {
        waypoints.push(wpt);
      } else {
        waypoints = [wpt];
        activeIndex = 0;
      }
      version += 1;
    }
  }

  function setRouteFromIds(airportIds) {
    const next = [];
    for (const id of airportIds) {
      const ap = AIRPORT_MAP[id];
      if (ap) next.push(makeAirportWaypoint(ap));
    }
    waypoints = next;
    activeIndex = 0;
    version += 1;
  }

  function removeWaypoint(index) {
    if (index < 0 || index >= waypoints.length) return;
    waypoints.splice(index, 1);
    if (waypoints.length === 0) {
      activeIndex = 0;
    } else if (activeIndex >= waypoints.length) {
      activeIndex = waypoints.length - 1;
    }
    version += 1;
  }

  function clearRoute() {
    waypoints = [];
    activeIndex = 0;
    version += 1;
  }

  function reverseRoute() {
    if (waypoints.length < 2) return;
    waypoints.reverse();
    activeIndex = 0;
    version += 1;
  }

  function setRouteMode(mode) {
    routeMode = mode === 'multi' ? 'multi' : 'direct';
    version += 1;
    return routeMode;
  }

  function toggleRouteMode() {
    return setRouteMode(routeMode === 'direct' ? 'multi' : 'direct');
  }

  function update(position) {
    if (waypoints.length === 0) return;
    const current = waypoints[activeIndex];
    if (!current) return;
    const dist = Math.hypot(current.x - position.x, current.z - position.z);
    // Auto-advance intermediate legs when passing within 380m
    if (dist < 380 && activeIndex < waypoints.length - 1) {
      activeIndex += 1;
      version += 1;
    }
  }

  function getTelemetry(position, airspeedKnots = 0) {
    const nearest = getNearestAirport(position.x, position.z);
    const hasRoute = waypoints.length > 0 && activeIndex < waypoints.length;

    if (!hasRoute) {
      return {
        hasRoute: false,
        waypoints,
        activeIndex,
        routeMode,
        version,
        activeWaypoint: null,
        finalDestination: null,
        legDistanceNm: 0,
        totalDistanceNm: 0,
        bearingDeg: null,
        eteMinutes: null,
        recommendedRunway: null,
        nearestAirport: nearest.airport,
        nearestDistanceNm: nearest.distanceNm,
      };
    }

    const active = waypoints[activeIndex];
    const finalDest = waypoints[waypoints.length - 1];
    const legMeters = Math.hypot(active.x - position.x, active.z - position.z);
    let totalMeters = legMeters;
    for (let i = activeIndex; i < waypoints.length - 1; i += 1) {
      totalMeters += Math.hypot(waypoints[i + 1].x - waypoints[i].x, waypoints[i + 1].z - waypoints[i].z);
    }

    const legDistanceNm = legMeters / 1852;
    const totalDistanceNm = totalMeters / 1852;
    const bearingDeg = computeBearingDeg(position.x, position.z, active.x, active.z);
    const eteMinutes = airspeedKnots > 15 ? (legDistanceNm / airspeedKnots) * 60 : null;
    const recommendedRunway = active.airport ? getBestApproachRunway(active.airport, bearingDeg) : null;

    return {
      hasRoute: true,
      waypoints,
      activeIndex,
      routeMode,
      version,
      activeWaypoint: active,
      finalDestination: finalDest,
      legDistanceNm,
      totalDistanceNm,
      bearingDeg,
      eteMinutes,
      recommendedRunway,
      nearestAirport: nearest.airport,
      nearestDistanceNm: nearest.distanceNm,
    };
  }

  return {
    airports: AIRPORTS,
    setDestinationAirport,
    addAirportLeg,
    handleMapSelection,
    setRouteFromIds,
    removeWaypoint,
    clearRoute,
    reverseRoute,
    setRouteMode,
    toggleRouteMode,
    update,
    getTelemetry,
    getRouteMode: () => routeMode,
    getWaypoints: () => waypoints,
    getActiveIndex: () => activeIndex,
    getVersion: () => version,
  };
}
