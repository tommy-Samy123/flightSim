# SkyBound — Web Flight Simulator

An MSFS-inspired, low-poly 3D web flight simulator built with Three.js and vanilla ES Modules (zero build step required), featuring multiple aircraft, three airports with distinct cities, interactive cockpit & sectional maps, and LAN multiplayer.

## Screenshots

| Runway 36 (`KSKY`) | In-Flight Chase View |
|---|---|
| ![Runway 36 Takeoff Ready](screenshots/runway.png) | ![In-Flight Chase View](screenshots/chase-flight.png) |

| Cockpit View & Live PFD | Wide Exterior View |
|---|---|
| ![Cockpit View](screenshots/cockpit.png) | ![Wide Exterior View](screenshots/wide-flight.png) |

## Features
- **4 Playable Aircraft** (selectable in the Hangar):
  - **SkyTrainer 172** (`PROP · LAND`): Balanced high-wing general aviation trainer with retractable tricycle gear and 3-stage flaps (`0° / 15° / 35°`).
  - **AquaSkimmer Amphibian** (`FLOATS · WATER`): Twin-pontoon seaplane with retractable amphibious wheels and high water-landing tolerance.
  - **Viper-X Interceptor** (`JET · 1200 KTS`): Twin-tail swept delta fighter with transparent green HUD glass, afterburners, aerobatic 360° loops, and `60°` combat flaps.
  - **Tesla Roadster** (`EV · VTOL`): Pearl-white & space-grey VTOL supercar with bottom/side air thrusters (`Q` / `E`), SpaceX rear boost, and a Tesla-style split-screen center touchscreen.
- **3 Airports & Unique Cities Across a Multi-Biome World (`24 km × 24 km`)**:
  - **KSKY — SkyHarbor Intl** (`RWY 36/18`, `0 FT`): Central coastal valley airport with downtown skyline and coastal lighthouse.
  - **KVTX — Vertex Mesa Intl** (`RWY 06/24`, `243 FT`): Elevated redstone canyon plateau with **Vertex Metropolis** (glass/copper skyscrapers, twin skybridge towers, and stadium dome).
  - **KCRN — Crescent Bay Intl** (`RWY 11/29`, `5 FT`): Coastal peninsula airport with **Crescent Bay** (Art-Deco waterfront towers, harbor pier, rotating Ferris wheel, and suspension bridge).
  - All runways feature 4 exit taxiways with yellow centerlines, parallel taxiways, aprons, PAPI lights, ATC towers, and rotating windsocks.
- **Navigation, Cockpit Maps & Mini-Map**:
  - **Cockpit Second-Panel Map**: Interactive MFD navigation map in all aircraft (and right-side Tesla touchscreen map in the Roadster) with clickable airports, zoom, direct/multi-leg route mode, and visible runway orientations.
  - **Large Sectional Map (`M`)**: Full-world route planner with pan/zoom, runway orientation & designators, airport directory, custom waypoints, and live pilot tracking.
  - **Chase / Wide Mini-Map**: Heading-up local radar mini-map showing surrounding terrain, runway orientations, and active navigation line.
- **LAN Multiplayer**:
  - Built-in zero-dependency Python HTTP + WebSocket server (`server.py`) for flying together on your local network.
  - Choose your **Callsign** and **Starting Airport** in the Hangar; see other pilots in 3D with floating nameplates and live trackers on all maps.

## Controls
| Input | Action |
|---|---|
| `Mouse` | Pitch & Roll (virtual yoke) |
| `W` / `S` | Throttle Up / Down |
| `Q` / `E` | VTOL Ascend / Descend (Roadster) |
| `A` / `D` | Rudder Left / Right |
| `I` | Toggle Engine ON / OFF |
| `F` | Cycle Flaps (`0°` / `15°` / `35°` / `60°`) |
| `G` | Toggle Landing Gear (blocked while on ground) |
| `B` | Hold Wheel Brakes |
| `C` | Cycle Camera (`CHASE` / `COCKPIT` / `WIDE`) |
| `M` | Open Large Sectional Route Map |
| `Arrow Keys` | Look around in `COCKPIT` / Orbit in `WIDE` |
| `Space` | Reset `COCKPIT` or `WIDE` Camera View |
| `L` | Toggle Pointer Lock Mouse Mode |
| `X` | Toggle Mouse Flight Control (free mouse cursor without steering) |
| `R` | Reset to Selected Starting Runway |
| `H` | Toggle Controls Help Panel |

## Running Locally & LAN Multiplayer

Start the built-in Python HTTP + WebSocket server (binds to `0.0.0.0:8125` by default):

```powershell
python server.py
```

- Open `http://127.0.0.1:8125` on your computer.
- Share the printed **LAN URL** (e.g. `http://192.168.x.x:8125`) with others on your local network to fly together.
- *(Solo-only fallback)*: You can still serve static files with `python -m http.server 8125 --bind 127.0.0.1` if you don't need LAN multiplayer.
