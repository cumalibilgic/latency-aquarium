# Security policy

Only the latest version on `main` receives fixes.

## Reporting a problem

Please do not open a public issue for a vulnerability. If the **Security** tab of this repository
offers **Report a vulnerability**, use it. Otherwise contact the maintainer through their
[GitHub profile](https://github.com/cumalibilgic) and leave the details out of the first message.

## What to expect from the app

- It listens on `127.0.0.1` and has no login. Anyone who can use your computer account can use it.
- Requests with a foreign `Host` or `Origin` header are refused, which protects against other
  websites and DNS rebinding.
- Recordings are stored unencrypted in `data/aquarium.sqlite3`.
- Shared files hide names, hosts and ids by default. Ports and times remain visible.

Ways around any of these points are worth reporting. Exposing the port to a network on purpose is
outside the threat model.
