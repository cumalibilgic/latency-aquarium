# Latency Aquarium

**Your network connections as a living aquarium, with a rewind button.**

[![CI](https://github.com/cumalibilgic/latency-aquarium/actions/workflows/ci.yml/badge.svg)](https://github.com/cumalibilgic/latency-aquarium/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4fe3dc.svg)](LICENSE)

[Türkçe](README.tr.md)

Every target you watch is a fish. When connections slow down, its fish tires and sinks. When they
fail, it fades to grey near the sand. When the target recovers, the fish darts back up. Every
session is recorded, so you can drag the timeline back and watch last night's outage happen again.

**[Try the online demo](https://cumalibilgic.github.io/latency-aquarium/)**. It runs in your browser with simulated data. Live monitoring
needs the app on your own computer.

![Network Recovery demo: six fish fade during an outage and recover one by one](docs/media/demo.gif)

*The app itself, playing its built-in Network Recovery demo at 4x speed.*

## What it does

- **Shows trouble at a glance.** Each condition has its own movement, icon and wording, so you never
  depend on colour alone.
- **Replays the past.** Play, pause, scrub, change speed from 0.5x to 4x, and jump between problems.
  This also works while a live session is still running.
- **Tells failures apart.** DNS errors, refused connections and timeouts are recorded separately.
  Missing data is drawn as a gap, never filled in.
- **Judges each target by its own normal.** A server that always needs 150 ms is healthy. A database
  that jumps from 9 ms to 90 ms is not.
- **Shares safely.** Export a PNG, a short WebM clip or a JSON session. Names and addresses are
  hidden unless you choose otherwise.
- **Stays on your computer.** No account, no telemetry, no cloud service.

| Details for one target | A gap in the data |
| --- | --- |
| ![Database details with connect time chart](docs/media/details.png) | ![Offsite backup shown as an outlined fish without data](docs/media/intermittent.png) |

## Quick start on Windows

You need [Python 3.11+](https://www.python.org/downloads/) and [Node.js 22.12+](https://nodejs.org/).
Administrator rights are not needed. In PowerShell:

```powershell
git clone https://github.com/cumalibilgic/latency-aquarium.git
cd latency-aquarium
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

The app opens at <http://127.0.0.1:8765>. Press Ctrl+C in the terminal to stop it.
`-ExecutionPolicy Bypass` applies to that one command and does not change your system settings.

The [Windows guide](docs/windows.md) covers other ports, updating and common problems.

<details>
<summary>Linux and macOS</summary>

The backend and frontend are platform independent. The scripts are not, so run the steps yourself:

```sh
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install --require-hashes -r requirements.lock
cd ../frontend
npm ci && npm run build
cd ../backend
.venv/bin/python -m latency_aquarium
```

</details>

## Demo mode

The app opens in demo mode. It runs entirely in the browser with simulated data, needs no network,
and says so on screen. The data is generated from fixed seeds, so everyone sees the same thing.

| Scenario | What happens |
| --- | --- |
| Stable Network | Every service answers in its usual time |
| Latency Spike | A slow database drags two other services with it |
| Intermittent Connection | Two services flap and one stops reporting for a while |
| Network Recovery | A full outage, then services return one by one |

## Live mode

1. Open **Live** and add a hostname or IP address, a TCP port and an interval.
2. Press **Start measuring**. Nothing is measured before that, and only the targets you ticked are
   contacted.
3. Press **Stop measuring** when you are done. The session is saved in **History**.

Each measurement opens a TCP connection, times the handshake and closes it without sending data.

- **It is not a ping.** ICMP is not used, and the times are not comparable with `ping`.
- **A failed attempt is not packet loss.** The app shows the share of failed connection attempts and
  calls it that.
- DNS lookup time is stored separately and is not part of the connect time.

Only measure systems you are allowed to connect to. Frequent connections can show up in server logs.

## Replay

Open a session in **History**, or go back in time during a live session with the timeline. Tall red
bars are failures, shorter orange and yellow bars are slow periods, and hatched areas have no data.
**Return to live** takes you back to the present. Replay never changes recorded data.

Exported JSON files can be opened from **History** on any computer. They are checked before they are
shown and are not added to your own recordings. The [file format](docs/session-format.md) is
documented.

### Keyboard

| Key | Action |
| --- | --- |
| Space | Pause or resume |
| Left, Right on the timeline | Move 1 second, or 10 with Shift |
| Home, End on the timeline | Jump to the start or end |
| N, P | Jump to the next or previous problem |
| Escape | Close target details |

**Reduce motion** follows your system setting until you change it. Fish then rest in place and show
their condition through position, colour and text.

## Architecture

```mermaid
flowchart LR
    T[Your targets] <-- TCP connect --> M[Monitor]
    subgraph Backend [Backend, FastAPI on 127.0.0.1]
        M --> DB[(SQLite)]
        M --> H[WebSocket hub]
        DB --> A[HTTP API]
    end
    subgraph Browser
        H --> S[Session data]
        A --> S
        D[Demo scenarios] --> S
        F[Session files] --> S
        S --> C[Replay clock]
        C --> E[Canvas engine]
        C --> R[React controls]
    end
```

Demo, live, recorded and imported sessions share one data model and one clock, so replay is not a
separate feature that can drift. The canvas engine has its own animation loop and React never renders
per frame. More in [docs/architecture.md](docs/architecture.md).

## Privacy and security

- The server listens on `127.0.0.1` only, unless you change `LATENCY_AQUARIUM_HOST`.
- HTTP and WebSocket requests are checked for `Host` and `Origin`, so other websites cannot use the
  API through your browser.
- Sessions are stored unencrypted in `data/aquarium.sqlite3` in the project folder. Delete them in
  **History** or remove the file.
- Fonts and scripts are bundled. The interface contacts nothing but the local server.
- **There is no login.** Do not expose the port to a network you do not trust.

## Development

```powershell
.\scripts\setup.ps1 -Dev    # adds test and lint tools
.\scripts\dev.ps1           # hot reload on http://127.0.0.1:5180
.\scripts\check.ps1         # everything CI runs, except end to end
.\scripts\check.ps1 -E2E    # also Playwright, in your installed Chrome
```

Individual test commands:

```powershell
cd backend;  .\.venv\Scripts\python -m pytest
cd frontend; npm test
cd frontend; npm run test:e2e
```

Tests use local servers and fakes. None of them needs the internet.

## Roadmap

- HTTP and TLS timing next to TCP
- Notes on the timeline, such as "router restarted"
- Comparing two sessions
- Automatic clean-up of old recordings
- A Turkish interface

## Contributing

Bug reports, ideas and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
