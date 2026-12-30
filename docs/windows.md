# Windows guide

## Run the scripts directly

Windows blocks local scripts by default on some computers. You can allow them for the current
PowerShell window only:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\setup.ps1
.\scripts\start.ps1
```

The setting disappears when you close the window. No script in this project changes it permanently or
asks for administrator rights.

## What setup does

- Creates a Python environment in `backend\.venv`
- Installs pinned Python and Node packages inside the project folder
- Builds the interface into `frontend\dist`

To uninstall, delete the project folder.

## Production and development

| | `start.ps1` | `dev.ps1` |
| --- | --- | --- |
| Address | <http://127.0.0.1:8765> | <http://127.0.0.1:5180> |
| Interface | Built files served by the backend | Vite with hot reload |
| Backend changes | Restart needed | Restart needed |

## Update

```powershell
git pull
.\scripts\setup.ps1
```

Your recordings in `data\` are kept.

## Settings

| Environment variable | Default | Meaning |
| --- | --- | --- |
| `LATENCY_AQUARIUM_PORT` | `8765` | Port, also available as `start.ps1 -Port` |
| `LATENCY_AQUARIUM_DB` | `data\aquarium.sqlite3` | Database file |
| `LATENCY_AQUARIUM_HOST` | `127.0.0.1` | Listen address. There is no login, so keep it local |
| `LATENCY_AQUARIUM_ALLOWED_HOSTS` | empty | Extra host names to accept, separated by commas |

`dev.ps1` expects the backend on port 8765.

## Common problems

**The port is already in use.** Choose another one: `.\scripts\start.ps1 -Port 8900`

**A closed port on this computer takes two seconds to show as refused.** Windows retries refused
connections before it reports them. The result is still correct.

**The fish do not move.** Check **Reduce motion** in the **View** menu. It follows
*Settings > Accessibility > Visual effects > Animation effects* until you change it in the app.

**Everything times out.** A firewall may be dropping connections silently. A drop appears as a
timeout, a rejection as refused.
