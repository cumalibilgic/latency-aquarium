# Contributing

Thanks for helping. For anything larger than a small fix, please open an issue first so we can agree
on the approach.

## Setup

Follow [Development in the README](README.md#development), then run `.\scripts\check.ps1` once to
confirm that everything passes before you change anything.

## Guidelines

- **Keep the claims honest.** The app measures TCP connect time. Do not call it ping, and do not call
  failed attempts packet loss. Simulated data must always be labelled.
- **Never measure without being asked.** No scanning, no default targets, no measurements before the
  user presses Start.
- **Private by default.** Nothing leaves the computer, and shared files hide names and addresses
  unless the user opts out.
- **Never rely on colour or motion alone.** Every condition also needs a shape and text.
- **No new dependency** without a clear reason in the pull request.
- Tests must pass without internet access.

## Pull requests

1. Create a branch from `main`.
2. Add or update tests for behaviour you change.
3. Run `.\scripts\check.ps1 -E2E`.
4. Use [Conventional Commits](https://www.conventionalcommits.org/), for example
   `feat: add timeline notes` or `fix: close sockets on timeout`.
5. Add a line under "Unreleased" in [CHANGELOG.md](CHANGELOG.md) if users will notice the change.

## Updating dependencies

Python packages are pinned with hashes. After editing `backend/pyproject.toml`, regenerate both lock
files with [uv](https://docs.astral.sh/uv/):

```powershell
cd backend
uv pip compile pyproject.toml --universal --python-version 3.11 --generate-hashes -o requirements.lock
uv pip compile pyproject.toml --extra dev --universal --python-version 3.11 --generate-hashes -o requirements-dev.lock
```

## Updating the pictures

If a change is visible in the README, regenerate the media with
`frontend/scripts/capture-media.mjs`. Do not edit screenshots by hand.
