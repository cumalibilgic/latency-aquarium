# Changelog

This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
[Semantic Versioning](https://semver.org/).

## Unreleased

## [0.2.0] - 2026-12-30

### Added

- Short introduction on the first visit that leads to a problem. It can be closed, is remembered, and
  can be opened again from the demo panel
- Numbered steps, an example target and a summary of planned connections in Live
- Names and shortcuts on the view controls

### Changed

- **Next problem** is labelled, shows the time it jumps to and starts over after the last problem
- Timeline with larger names, the current condition of each target, symbols on the bars and the time
  at the playhead. Names are now visible on phones too
- Clearer order in the side panel, with counts of targets in trouble and of problems
- Fish alternate between beating and gliding, with softer fins and calmer colours
- The camera glides when panels appear or disappear

### Fixed

- Fish labels move above or below to keep off other fish, and stay clear of the view controls
- Live waits for the saved targets instead of showing an empty list first
- Shaders no longer rely on undefined `smoothstep` and `pow` results

## [0.1.0] - 2026-12-30

### Added

- 3D aquarium in Three.js: six procedural fish species, reef, caustics, light shafts, bubbles
- Camera that follows a fish, limited orbit and zoom, reset, fullscreen and cinematic mode
- View menu with 3D or 2D, quality levels, automatic quality, camera drift and water motion
- Automatic switch to the 2D view when WebGL is missing or fails
- Hint that explains why the fish stand still when the system asks for reduced motion
- Average connect time and share of failed attempts in the target list
- Animated aquarium with six fish species whose behaviour reflects connection health
- Offline demo mode with four deterministic scenarios
- Live mode measuring TCP connect time, with DNS errors, refusals and timeouts told apart
- Session history in SQLite
- Replay with scrubbing, four speeds, problem markers, visible data gaps and return to live
- PNG, WebM and JSON sharing that hides names and addresses by default
- Validated import of session files
- Reduced motion, keyboard control and text status for every target
- List of problems as text, and N and P shortcuts to move between them
- Online demo on GitHub Pages
- PowerShell scripts for setup, start, development and checks

[0.2.0]: https://github.com/cumalibilgic/latency-aquarium/releases/tag/v0.2.0
[0.1.0]: https://github.com/cumalibilgic/latency-aquarium/releases/tag/v0.1.0
