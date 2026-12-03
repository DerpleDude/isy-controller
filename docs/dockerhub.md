# isy-controller

A modern replacement for the Universal Devices **ISY994 Admin Console** (the Java Web Start app that no longer runs
on current Java): an ASP.NET Core server that talks to your ISY and serves a React UI, all in one container.

Not affiliated with or endorsed by Universal Devices. Tested against an ISY994i on firmware 5.3.2.

**Source, docs and issues:** https://github.com/DerpleDude/isy-controller

![Devices and scenes with live status and device settings](https://raw.githubusercontent.com/DerpleDude/isy-controller/main/docs/screenshots/devices.png)

## Features

| Area | Features |
|------|----------|
| Devices & scenes | Live status, on/off/dim/fast/brighten/query, device On Level and Ramp Rate, rename, move to folder, add devices by address or linking mode |
| Scenes | Create, rename, delete, add/remove members as controller or responder, per-responder On Level / Ramp Rate |
| Programs | Folder tree, full If / Then / Else viewer and editor, copy, new program/folder, delete, run, stop, enable |
| Variables | Integer and state variables, edit value and init value |
| System | Controller info, clock, network, modules, query all, reboot |
| Backup & restore | Whole-controller backup in the Java console's archive format, download, upload, restore |

![Program viewer](https://raw.githubusercontent.com/DerpleDude/isy-controller/main/docs/screenshots/programs.png)

![Program editor](https://raw.githubusercontent.com/DerpleDude/isy-controller/main/docs/screenshots/program-editor.png)

## Quick start

Create a `.env` file:

```
ISY_URL=http://192.168.1.50
ISY_USER=admin
ISY_PASSWORD=your-password
TZ=America/New_York
```

Run it:

```
docker run -d --name isy-controller --restart unless-stopped \
  --env-file .env -p 127.0.0.1:5080:8080 -v ./data:/app/data \
  nandordocker/isy-controller:latest
```

or with Docker Compose:

```yaml
services:
  isy-controller:
    image: nandordocker/isy-controller:latest
    env_file: .env
    ports:
      - "127.0.0.1:5080:8080"
    volumes:
      - ./data:/app/data
    restart: unless-stopped
```

Then open http://localhost:5080.

The app has no login of its own yet: anyone who can open the page can control the house, which is why the examples
bind to `127.0.0.1`. Use `5080:8080` to reach it from other devices on your network.

## Settings

| Variable | Required | Meaning |
|----------|----------|---------|
| `ISY_URL` | yes | The controller's address, e.g. `http://192.168.1.50` (https works too) |
| `ISY_USER`, `ISY_PASSWORD` | yes | The controller's admin login |
| `TZ` | no | Time zone for backup names and logs, e.g. `America/New_York` |
| `ISY_ALLOW_SELF_SIGNED_CERT` | no | Accept the ISY's self-signed https certificate (default `true`) |

Mount `/app/data` to keep backups: whole-controller backups go to `data/backups/isy`, and a copy of all programs is
saved to `data/backups/programs` before every program change.

## Try it without a controller

The repository includes a pretend ISY with a made-up home:
`docker compose -f docker-compose.demo.yml up`, then open http://localhost:5090.
See the [GitHub README](https://github.com/DerpleDude/isy-controller#try-it-without-a-controller).

## Tags

- `latest`: the newest release
- `0.7.3`, `0.7.1`, …: specific versions (shown at the bottom of the app's sidebar)

## Status

Restore follows the original console's sequence exactly but has not yet been exercised end to end on a live
controller. Firmware upgrade, network resources, notifications and Z-Wave/ELK modules are not implemented yet.
