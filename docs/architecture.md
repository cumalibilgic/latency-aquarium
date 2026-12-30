# Architecture

## Backend

`backend/latency_aquarium/`

| Module | Responsibility |
| --- | --- |
| `probe.py` | One timed connection attempt and its classification |
| `monitor.py` | Measurement loops of the running session, start and stop |
| `hub.py` | Sends live messages to WebSocket clients |
| `storage.py` | SQLite schema and queries |
| `models.py` | Validated data shapes, including host names and ports |
| `security.py` | `Host` and `Origin` checks |
| `app.py` | Routes, start-up and shutdown |

**Limits.** At most 24 targets, 16 connections at once, intervals from 1 to 300 seconds, and 3
seconds each for DNS and connecting. A target is never probed twice at the same time. If an attempt
takes longer than the interval, missed rounds are skipped.

**Two address families.** For host names, the first IPv4 address is tried, then the first IPv6
address. The reported time belongs to the attempt that succeeded.

**One session at a time.** Targets are copied into the session when it starts, so later edits do not
rewrite history. If the process dies, the open session is closed at its last measurement on the next
start.

**Slow clients.** Publishing never waits. A browser that stops reading is disconnected, reconnects
and reloads the session.

## Frontend

`frontend/src/`

| Folder | Responsibility |
| --- | --- |
| `domain/` | Pure logic: conditions, sessions, replay clock, demo data |
| `aquarium/` | The shared view contract and the 2D canvas engine |
| `aquarium/three/` | The 3D engine: scene, water, camera, picking, quality |
| `aquarium/three/fish/` | Species, geometry, skins, materials and swimming |
| `aquarium/three/reef/` | Rocks, sand, corals and plants |
| `state/` | Application store, connects the API with the view |
| `api/` | HTTP client and reconnecting WebSocket |
| `share/` | Session files, pictures and clips |
| `ui/` | React components |

**Sessions and clocks.** A `SessionData` holds samples per target and only grows. A `PlaybackClock`
holds a position on its timeline. Everything on screen is a function of the two. Live mode is a clock
pinned to the end of a session that keeps growing.

**Rendering.** `AquariumEngine` (2D) and `AquariumEngine3D` implement the contract in
`aquarium/view.ts`. Each owns its `requestAnimationFrame` loop: advance the clock, read each target's
condition, draw. React subscribes to the store and refreshes numbers a few times per second. Engines
are loaded on demand, so a 2D session never downloads Three.js.

**Two kinds of time.** Conditions come from the playback clock. Swimming, water and camera run on
their own time, so fish keep moving while playback is paused, and nothing in the animation can change
a measurement.

**A 3D frame.** Caustics are computed by bending light through the waves and collected in a texture.
The scene is drawn with that texture projected onto everything, and with water absorbing light over
distance. Light shafts are then marched through the same texture against the depth buffer, and a
final pass applies them with color grading. Fish are procedural meshes whose body wave runs in the
vertex shader. Their skins are painted once on the GPU.

**Starting.** All shaders start compiling together, on threads of the graphics driver, while the
interface stays usable. Until they are done nothing is drawn, the loading message stays and no data
time passes.

**Swimming.** `fish/swim.ts` has no dependency on Three.js and is tested on its own. A condition maps
to a `Look` (speed, tail beat, colour, depth, lean), and values glide from one look to the next. Fish
keep their distance in space and also spread across the view, so they rarely hide each other.

**Quality.** `three/quality.ts` limits resolution, shadows, caustics, shafts, particles and plants.
Auto measures frame times in windows of 60 frames and only steps down.

**Fallback.** The store picks 2D without WebGL 2 or with software rendering. A lost context or a
rejected shader switches a running session to 2D. `dispose()` frees every GPU resource and the
context itself.

**Labels and exports.** Names are HTML buttons that the engine positions each frame. PNG and WebM
files are composed on a separate canvas in the same task as the drawing, with their own labels, so
hidden names never reach a file.

## How a condition is chosen

| Condition | Rule |
| --- | --- |
| Connection failing | The latest attempt failed |
| Recovering | One of the first three successes after a failure |
| Very slow | Above 4 times the baseline and at least 200 ms above it |
| Slower than usual | Above 1.8 times the baseline and at least 40 ms above it |
| Steady | Everything else |
| No data | Silence for longer than 3 intervals and at least one interval plus 10 seconds |

The baseline is the median of the last 60 normal attempts. Slow attempts are left out, so an incident
cannot redefine normal while it lasts. After 60 slow attempts in a row, the new level is accepted.
Before five results exist, fixed limits of 200 ms and 400 ms apply.
