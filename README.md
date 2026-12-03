# isy-controller

A modern replacement for the Universal Devices **ISY994 Admin Console** (the Java Web Start app that no
longer runs on current Java). An ASP.NET Core (.NET 10) server talks to the controller and serves a React UI;
the whole thing runs as one Docker container.

Not affiliated with or endorsed by Universal Devices. Built and tested against an ISY994i on firmware 5.3.2.

## What it does

| Area | Features |
|------|----------|
| Devices & scenes | Live status, on/off/dim/fast/brighten/dim/query, device On Level and Ramp Rate, rename, move to folder, add devices by address or linking mode |
| Scenes | Create, rename, delete, add/remove members as controller or responder, per-responder On Level / Ramp Rate per controller |
| Programs | Folder tree, full If / Then / Else viewer and editor, copy, new program/folder, delete, run If/Then/Else, stop, enable |
| Variables | Integer and state variables, edit value and init value |
| System | Controller info, clock, network, modules, query all, reboot |
| Backup & restore | Whole-controller backup in the Java console's archive format (interchangeable), download, upload, restore |

Every change that rewrites programs takes a backup of all programs first (`data/backups/programs`), and a restore
always takes a fresh full backup before touching the controller.

## Run it

1. Create `.env` next to `docker-compose.yml` (see `.env.example`). It is never committed or copied into the image:

   ```
   ISY_URL=http://192.168.1.50
   ISY_USER=admin
   ISY_PASSWORD=...
   TZ=America/New_York
   ```

2. Start it, either from the published image or by building locally:

   ```
   docker compose pull && docker compose up -d     # image: nandordocker/isy-controller
   docker compose up -d --build                    # or build from source
   ```

3. Open http://localhost:5080.

The port is bound to `127.0.0.1` because anyone who can open the page can control the house (the app has no login
of its own yet). To reach it from other devices, change the mapping in `docker-compose.yml` to `"5080:8080"`.

Backups are kept in `./data` on the host.

## Develop

```
cd server && dotnet run                       # API on http://localhost:5080, reads ../.env
cd web && npm install && npm run dev          # UI on http://localhost:5173, proxies /api to :5080
cd web && npm test                            # component tests
```

The version shown in the app comes from `VERSION`.

## Layout

| Path | What |
|------|------|
| `server/Isy/IsyClient.cs` | Calls to the ISY: REST, SOAP, program and file uploads. Throttled, because the 994 drops connections under load |
| `server/Isy/IsyEventStream.cs` | One subscription WebSocket to the ISY, fanned out to browsers as Server-Sent Events |
| `server/Isy/ProgramParser.cs`, `ProgramWriter.cs` | Program XML ⇄ JSON; unedited items are written back byte-for-byte |
| `server/Isy/BackupService.cs` | Whole-controller backup and restore |
| `web/src/pages`, `web/src/components` | The UI |
| `docs/isy-api/console-protocol.md` | How the original console talks to the controller where UDI's published API doesn't cover it |
| `docs/feature-inventory.md` | Every feature of the original console, with the controller call behind it |

## About the protocol notes

The controller publishes its own SOAP contract at `http://<isy>/WEB/udiws30.ws` (plus `/WEB/udiobjs.xsd` and
`/WEB/udievnts.xsd`); those files are not included here. Program editing, backup/restore and a few other features
use calls that aren't in that contract; `docs/isy-api/console-protocol.md` records the endpoints and message
shapes, which were determined for interoperability and verified against a live controller.

## Status

Restore follows the original console's sequence exactly but has not yet been exercised end to end on a live
controller. Firmware upgrade, network resources, notifications and Z-Wave/ELK modules are not implemented yet;
see `docs/feature-inventory.md`.
