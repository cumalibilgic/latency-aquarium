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
| `aquarium/` | Canvas engine, scene, fish movement and drawing |
| `state/` | Application store, connects the API with the view |
| `api/` | HTTP client and reconnecting WebSocket |
| `share/` | Session files, pictures and clips |
| `ui/` | React components |

**Sessions and clocks.** A `SessionData` holds samples per target and only grows. A `PlaybackClock`
holds a position on its timeline. Everything on screen is a function of the two. Live mode is a clock
pinned to the end of a session that keeps growing.

**Rendering.** `AquariumEngine` owns `requestAnimationFrame`. Each frame it advances the clock, reads
each target's condition and draws. React subscribes to the store and refreshes numbers a few times
per second. If frames stay slow, the engine drops to 1x resolution and removes the light rays.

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
