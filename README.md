# SkyBound — Web Flight Simulator

An MSFS-inspired, low-poly 3D web flight simulator built with Three.js and vanilla ES Modules (zero build step required).

## Screenshots

| Runway 36 (`KSKY`) | In-Flight Chase View |
|---|---|
| ![Runway 36 Takeoff Ready](screenshots/runway.png) | ![In-Flight Chase View](screenshots/chase-flight.png) |

| Cockpit View & Live PFD | Wide Exterior View |
|---|---|
| ![Cockpit View](screenshots/cockpit.png) | ![Wide Exterior View](screenshots/wide-flight.png) |

## Features (Phase 1 Foundation)
- **Aircraft**: Low-poly general aviation plane with spinning propeller/blur disc, animated ailerons, elevator, rudder, 3-stage flaps (`0° / 15° / 35°`), retractable landing gear, and navigation/strobe lights.
- **Airport & Runway (`KSKY · RWY 36`)**: Asphalt runway with threshold markings, centerline dashes, runway edge lights, PAPI lights, taxiway, apron, ATC tower with rotating radar, hangars, terminal, and animated windsock.
- **Polygon Terrain & Scenery**: Procedural low-poly hills, mountain ring, coastal bay, instanced forests, polygon city clusters, and drifting clouds.
- **HUD & Telemetry**: IAS (knots), Altitude (ft), Vertical Speed (FPM), Heading & runway distance, virtual yoke reticle + artificial horizon, engine/flaps/gear/throttle indicators.

## Controls
| Input | Action |
|---|---|
| `Mouse` | Pitch & Roll (virtual yoke) |
| `W` / `S` | Throttle Up / Down |
| `A` / `D` | Rudder Left / Right |
| `E` | Toggle Engine ON / OFF |
| `F` | Cycle Flaps (`UP 0°` → `T/O 15°` → `LDG 35°`) |
| `G` | Toggle Landing Gear (blocked while on ground) |
| `B` | Hold Wheel Brakes |
| `C` | Cycle Camera (`CHASE` / `COCKPIT` / `WIDE`) |
| `Arrow Keys` | Look around in `COCKPIT` / Orbit in `WIDE` |
| `Space` | Reset `COCKPIT` or `WIDE` Camera View |
| `L` | Toggle Pointer Lock Mouse Mode |
| `R` | Reset to Runway 36 |
| `H` | Toggle Controls Help Panel |

## Running Locally
Because the app uses ES Modules, serve the folder over HTTP:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8000` in your browser.
