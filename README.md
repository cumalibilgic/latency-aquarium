# Latency Aquarium

**Your network connections as a living 3D aquarium, with a rewind button.**

[![CI](https://github.com/cumalibilgic/latency-aquarium/actions/workflows/ci.yml/badge.svg)](https://github.com/cumalibilgic/latency-aquarium/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4fe3dc.svg)](LICENSE)

**[Try the online demo](https://cumalibilgic.github.io/latency-aquarium/)** · [Install on Windows](#quick-start-on-windows) · [Measure your own network](#live-mode) · [Türkçe](README.tr.md)

Every target you watch is a fish. When connections slow down, its fish tires and sinks. When they
fail, it fades to grey near the sand. When the target recovers, the fish darts back up. Every
session is recorded, so you can drag the timeline back and watch last night's outage happen again.

The online demo runs in your browser with simulated data. Press **Next problem** to see a service
fail. Live monitoring needs the app on your own computer.

[![The app playing its Latency Spike demo: the database fish tires, sinks and recovers, then the timeline is dragged back](docs/media/promo.webp)](docs/media/promo.mp4)

*The app itself, playing its built-in Latency Spike demo. [Watch the video in full quality](docs/media/promo.mp4).*

## What it does

- **Shows trouble at a glance.** Each condition has its own movement, icon and wording, so you never
  depend on colour alone.
- **Looks like a reef.** Six fish species swim with a real body wave among rocks, corals and kelp,
  under moving caustics and light shafts. Everything is generated in code, without downloaded models
  or textures.
- **Replays the past.** Play, pause, scrub, change speed from 0.5x to 4x, and jump between problems.
  This also works while a live session is still running.
- **Tells failures apart.** DNS errors, refused connections and timeouts are recorded separately.
  Missing data is drawn as a gap, never filled in.
- **Judges each target by its own normal.** A server that always needs 150 ms is healthy. A database
  that jumps from 9 ms to 90 ms is not.
- **Shares safely.** Export a PNG, a short WebM clip or a JSON session. Names and addresses are
  hidden unless you choose otherwise.
- **Stays on your computer.** No account, no telemetry, no cloud service.

| Following one target | A gap in the data |
| --- | --- |
| ![The camera follows the database fish next to its connect time chart](docs/media/details.jpg) | ![Offsite backup shown as a hatched outline while it has no data](docs/media/intermittent.jpg) |

| A full outage | Cinematic mode |
| --- | --- |
| ![Six grey fish resting near the sand while every connection times out](docs/media/outage.jpg) | ![The tank without panels, with one line of status](docs/media/cinematic.jpg) |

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

If something goes wrong:

| Message or symptom | What to do |
| --- | --- |
| Python 3.11 or newer was not found | Install Python, then open a new PowerShell window |
| Node.js 22.12 or newer was not found | Install Node.js, then open a new PowerShell window |
| Running scripts is disabled on this system | Use the full commands above, with `-ExecutionPolicy Bypass` |
| The port is already in use | Add `-Port 8900` to the start command |
| "The local service is not running" in the app | Run the start command and keep its window open |
| The fish stand still | Turn off **Reduce motion** in the **View** menu |

The [Windows guide](docs/windows.md) has more on settings, updating and common problems.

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

## The 3D view

| Control | What it does |
| --- | --- |
| Click a fish, its label or a target | Selects it. Clicks in the tank also send the camera after it |
| Drag | Looks around, within limits |
| Mouse wheel, + and - | Zooms |
| **Cinematic mode** | Hides every panel. Escape brings them back |
| **View** | 3D or 2D, quality, camera drift, water motion, reduced motion |

**Quality** is Low, Medium, High or Auto. Auto starts high and steps down when the measured frame
time stays above 24 ms. Hidden tabs do not draw.

**2D stays available.** The app uses it on its own when the browser has no WebGL 2 or only software
rendering, and when the 3D view fails while running. Time and selection are kept. It also
works [on a phone](docs/media/mobile.jpg).

![The same moment in the 2D and the 3D view](docs/media/2d-and-3d.jpg)

Frame times of version 0.1.0, measured on one laptop with an NVIDIA RTX 4070 Laptop GPU, in Chrome on Windows 11, with
the frame rate limit off. Other machines will differ. `frontend/scripts/measure-performance.mjs`
measures yours.

| Window | Low | Medium | High |
| --- | --- | --- | --- |
| 1440 x 900 | 2.6 ms | 3.8 ms | 4.7 ms |
| 1920 x 1080 | 2.8 ms | 4.6 ms | 5.5 ms |
| 2560 x 1440 | 3.0 ms | 5.2 ms | 7.6 ms |

## Live mode

1. [Install and start the app](#quick-start-on-windows), then open **Live**.
2. Add a hostname or IP address, a TCP port and an interval. A web server usually listens on 443. To
   try it without a server of your own, choose **Fill in this app as an example**.
3. Tick the targets to measure. The app shows how often it will connect.
4. Press **Start measuring**. No target is contacted before that.
5. Press **Stop measuring** when you are done. The session is saved in **History**.

Each measurement opens a TCP connection, times the handshake and closes it without sending data.

- **It is not a ping.** ICMP is not used, and the times are not comparable with `ping`.
- **A failed attempt is not packet loss.** The app shows the share of failed connection attempts and
  calls it that.
- DNS lookup time is stored separately and is not part of the connect time.

Only measure systems you are allowed to connect to. Frequent connections can show up in server logs.

## Replay

Open a session in **History**, or go back in time during a live session with the timeline. Tall red
bars are failures, shorter orange and yellow bars are slow periods, and hatched areas have no data. **Next problem**
shows the time it will jump to, and starts over after the last one.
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
| F | Follow the selected fish, or stop following |
| +, -, 0 | Zoom in, zoom out, reset the camera |
| C | Cinematic mode |
| Escape | Leave cinematic mode, or close target details |

**Reduce motion**, in the **View** menu, follows your system setting until you change it. Fish then
rest in place and show their condition through position, colour and text. When your system setting is
the reason, the tank says so and offers to turn motion on.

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
        C --> E[3D or 2D engine]
        C --> R[React controls]
    end
```

Demo, live, recorded and imported sessions share one data model and one clock, so replay is not a
separate feature that can drift. Both engines have their own animation loop and React never renders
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
