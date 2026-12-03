# ISY994 Admin Console 5.3.2: feature inventory

Every feature of the Universal Devices Java Admin Console (`insteon.jar`, firmware/console 5.3.2, `ISY-C-994`), listed
in the order a user meets it: main window, Main tab, Programs tab, Configuration tab, dialogs, then module-specific
UIs. It is the checklist for the C#/React replacement.

**How this was produced.** Static analysis of the jar's class files with home-grown Python (constant pools, method
bodies, label constants in `resources.nls.NLS`, the `*_en_US.properties` bundles and the built-in node/link
definitions under `resources/u7/def`). No console code was run and no decompiler was used. The controller was only
read (`/rest/config` for the installed modules). Labels are as shown to users; inferred items say so.

**Conventions**

* Class names are relative to `com.universaldevices` (`udi.insteon.X` = `com.udi.insteon.client.X`).
* **Controller call(s)**: SOAP action (POST `/services`, see console-protocol §0.1), REST path, or controller file path.
  `UDIService` is the documented generic node-command action; `DeviceSpecific` is the undocumented Insteon
  pass-through action (`<command>`, `<node>`, `<p1>`…`<p3>`, `<flag>`, `<CDATA>`), and its sub-command
  (e.g. `G_BL`) is given. `DB` = raw Insteon engine access through `DeviceSpecific` (`<IDB><op>1..4</op>…`).
* **Proto**: `doc` = in `udiws30.ws`, in a module contract the controller publishes (`/WEB/udizw1.ws` Z-Wave, `/WEB/udielk1.ws` ELK, `/WEB/udisep1.ws` SEP), or a UDI-published REST path (`/rest/nodes`, `/rest/programs`, `/rest/vars`,
  `/rest/query`, `/rest/status`, `/rest/config` …); `map` = described in
  [console-protocol.md](isy-api/console-protocol.md) (section given); `named` = the call or URL is known from the
  bytecode but its payload/response is not mapped yet; `ui` = client-side only, no controller call; `unk` = could not
  tell.
* **App**: whether our app has it today (`yes` / `partial` / `no`). Baseline: device and scene on/off/dim/fast/query,
  program run/stop/enable plus a read-only program viewer, variables view/set, system info, reboot, query all, live
  status.
* **Module/hardware**: this unit (`ISY 994i 1024 IR`) has these features installed per `GET /rest/config <features>`:
  OpenADR (21010), Networking Module (21040), AMI Electricity Meter (21050), Portal Integration - UDI (21075), plus
  built-in IR. Everything else (Z-Wave, Elk, Weather/Climate, Irrigation, A10/X10, Zigbee/RCS, NCD, EM3, Gas,
  Electricity Monitor, Lutron, NorthWrite, other portals) is marked module/hardware-dependent.

## Summary

Counts are table rows (one row = one item or a tight group of related controls). Rows that only point to another
section are not counted.

| Feature area | Items | doc | map | named | ui | unk | In app (yes / partial) |
|---|---|---|---|---|---|---|---|
| Start-up, login, status strip | 8 | 5 | 0 | 2 | 1 | 0 | 0 / 2 |
| File menu (backup/restore, users, write modes) | 14 | 7 | 2 | 3 | 2 | 0 | 1 / 1 |
| Link Management menu (linking, new device/scene) | 13 | 6 | 0 | 5 | 2 | 0 | 0 / 0 |
| Tools menu (log, error log, topology, diagnostics) | 14 | 1 | 2 | 10 | 1 | 0 | 0 / 1 |
| Help menu (about, modules, SSL, firmware upgrade) | 7 | 1 | 3 | 1 | 2 | 0 | 0 / 1 |
| Toolbar | 9 | 6 | 0 | 2 | 1 | 0 | 0 / 1 |
| Main tab: device tree, drag-drop, right-click menus | 34 | 21 | 1 | 10 | 1 | 1 | 4 / 0 |
| Main tab: overview and device panels | 12 | 6 | 0 | 6 | 0 | 0 | 2 / 2 |
| Main tab: scene panel and responder levels | 6 | 1 | 0 | 3 | 2 | 0 | 1 / 1 |
| Programs: Summary sub-tab | 11 | 0 | 3 | 4 | 4 | 0 | 0 / 3 |
| Programs: Details tree, buttons, right-click menu | 36 | 0 | 14 | 0 | 22 | 0 | 2 / 2 |
| Programs: program editor (schedule/condition/action) | 39 | 0 | 27 | 10 | 0 | 2 | 0 / 0 |
| Programs: Find/Replace | 6 | 0 | 0 | 0 | 6 | 0 | 0 / 0 |
| Programs: Variables sub-tab | 11 | 3 | 6 | 1 | 1 | 0 | 2 / 1 |
| Configuration: sub-tab strip | 4 | 2 | 1 | 1 | 0 | 0 | 0 / 0 |
| Configuration: clock and location | 20 | 15 | 0 | 1 | 4 | 0 | 0 / 0 |
| Configuration: system options | 9 | 1 | 0 | 8 | 0 | 0 | 1 / 0 |
| Configuration: network settings | 8 | 0 | 1 | 7 | 0 | 0 | 0 / 0 |
| Configuration: emails/notifications | 18 | 4 | 8 | 2 | 4 | 0 | 0 / 0 |
| Configuration: Networking module (resources, WOL, web) | 30 | 0 | 28 | 0 | 2 | 0 | 0 / 0 |
| Configuration: portals | 9 | 0 | 0 | 8 | 1 | 0 | 0 / 0 |
| Configuration: legacy calls without UI | 3 | 2 | 0 | 1 | 0 | 0 | 0 / 0 |
| Diagnostics: Event Viewer | 3 | 1 | 0 | 0 | 2 | 0 | 0 / 0 |
| Diagnostics: links tables and compare | 6 | 0 | 0 | 3 | 3 | 0 | 0 / 0 |
| Device options dialogs (Insteon) | 16 | 1 | 0 | 15 | 0 | 0 | 0 / 1 |
| Module: Z-Wave | 42 | 11 | 0 | 29 | 2 | 0 | 0 / 0 |
| Module: ELK | 11 | 8 | 0 | 3 | 0 | 0 | 0 / 0 |
| Module: IR | 5 | 0 | 3 | 1 | 1 | 0 | 0 / 0 |
| Module: Electricity | 26 | 4 | 14 | 7 | 1 | 0 | 0 / 0 |
| Module: Zigbee coordinator | 3 | 0 | 1 | 1 | 1 | 0 | 0 / 0 |
| Module: Climate / Weather / Irrigation | 3 | 0 | 2 | 1 | 0 | 0 | 0 / 0 |
| Module: Gas | 2 | 0 | 1 | 1 | 0 | 0 | 0 / 0 |
| Module: Energy-monitor and other device drivers | 7 | 4 | 0 | 3 | 0 | 0 | 0 / 0 |
| Module: Node Servers | 6 | 6 | 0 | 0 | 0 | 0 | 0 / 0 |
| **Total** | **451** | **116** | **117** | **149** | **66** | **3** | **13 / 16** |

## Biggest gaps for daily use of a home Insteon setup

Ranked by how often a home user needs them. All are `no` in the App column today.

1. **Scene editing**: create/rename/delete scenes, add a device as controller or responder (drag-drop or "Add to
   Scene"), remove from scene. `AddGroup`, `RenameGroup`, `RemoveGroup`, `MoveNode`, `RemoveFromGroup` (all doc). §2.1–2.3.
2. **Per-scene responder levels**: On Level / Ramp Rate (and retries) per responder per controller, with "Update".
   `/rest/links/groups/<scene>/controllers/<ctl>/responders/<rsp>/update/…` (named). §2.7.
3. **Adding devices**: Start/Finish Linking, New INSTEON Device by address with link options, Link a Sensor/Remote.
   `DiscoverNodes`/`CancelNodesDiscovery` (named), `AddNode` (doc). §1.3.
4. **Device local settings**: On Level, Ramp Rate, Backlight/LED brightness, Beep, KeypadLinc button grouping and
   toggle mode, the Options dialog (program lock, load sense, sensor heartbeat…). `/rest/nodes/<addr>/cmd/OL|RR|BL`
   (doc) and `DeviceSpecific` `G_/S_BL`, `G_/S_BG`, `G_/S_BT`, `GETPROPS`/`SETPROP` (named). §2.6, §5.3.
5. **Device maintenance**: Write Updates to Device, pending-write indicators, Automatic Writes (batch) and battery-write
   toggles, Restore Device, Replace Device With…, Delete, Rename (bulk), Enable/Disable, Move to Folder.
   Mostly doc; `RestoreDeviceFromNode`/`RestoreLink` named. §1.2, §2.2.
6. **Program editor**: create/edit/copy/delete programs and folders, conditions and actions, Save Changes.
   Fully mapped (console-protocol §1). §3.
7. **Backup and restore of the ISY** (and firmware upgrade). Mapped (§2, §3 of console-protocol). §1.2, §1.5.
8. **Troubleshooting tools**: Event Viewer with debug level 3, Show Device/ISY Links Table + Compare, Scene Test,
   Log and Error Log. `SetDebugLevel` (doc); `DeviceSpecific` `G_DEV_ALL`/`G_ISY_ALL`, `GetReport`, `GetErrorLog` (named). §1.4, §5.1–5.2.
9. **Clock, location and NTP** (drives sunrise/sunset schedules) and **system options** (query at restart, catch-up
   schedules). Doc except `SetSystemOptions` (named). §4.
10. **Email/notification setup**: SMTP, recipient groups, custom messages, Test. Doc + mapped. §4.

## 1. Main window

Shows: a frame with a menu bar (which also holds the toolbar buttons), a status strip (controller clock, sunrise, sunset, busy/update status) and three top-level tabs: **Main**, **Programs**, **Configuration**. Built by `common.ui.GUISystem.makeSystemFrame`, `ui.UDMenuSystem`, `ui.UPnPClientApplet.prepareViews`; the Insteon flavour is `client.ui.UDClientApplet` (extends `client.ud2.ui.UD2ClientApplet` → `ui.UPnPClientApplet`).

### 1.1 Start-up, login and session

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| ISY Finder (list of controllers: Add, Delete, Refresh, Save, Load; "Enter the URL") | ui.UDFinder | SSDP search + `GET /desc` | doc | no | Pick the controller. Our app is bound to one ISY via `.env`, so low value |
| Login dialog (User ID, Password) | ui.security.UserCredentialAuthenticate | HTTP Basic; with UPnP security on: `GetPublicKeys`, `GetLifetimeSequenceBase`, `SetSessionKeys`, `Authenticate`, `ExpireSessionKeys` | named | no | Our app has no login of its own yet (README). Security-mode handshake out of scope |
| License Agreement (Read / Agree) | ui.Disclaimer | `GetDisclaimerStatus`, `SetDisclaimerStatus` | named | no | One-time EULA flag |
| Start-up progress ("Loading Variables / Node Definitions / Nodes", "Starting Subscription") | ui.UPnPClientApplet.onInitialize (inferred name) | `GetSystemOptions`, variables, `/rest/profiles/...`, nodes, `GetAllD2D`, `Subscribe` | doc/map | partial | App loads nodes/programs/vars and opens one subscription |
| Version-mismatch prompt (console older than firmware) | ui.UPnPClientApplet | none | ui | no | n/a to us |
| Status strip: controller date/time, sunrise, sunset, "System - Busy" | common.ui.GUISystem, ui.SystemStatusMonitor | `GetSystemStatus`, `GetSystemTime`; busy events | doc | partial | App shows system info; no sunrise/sunset/busy strip (inferred) |
| Safe Mode warning (PLM not responding) | udi.insteon.InsteonNLS | system status event | doc | no | Important health signal |
| Write-pending / battery-write icons on tree nodes | client.ui.InsteonCellRenderer | node `<pending>` events (inferred) | doc | no | Shows which devices have queued writes |

### 1.2 Menu bar: File

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Logon | ui.UDMenuSystem (`LG`) | re-authenticate | named | no | |
| Set Userid/Password > Admin User / User n | ui.security.UserCredentialOperations | `SetUserCredentials` | doc | no | Validates 1-32 char user id, 5-20 char password, no `<>&:` |
| Refresh Device Status | ui.UDMenuSystem (`REFRESH_DEVICE_STATUS`) | `RefreshDeviceStatus` | named | partial | App has live status + query all; this re-sends cached status |
| Backup ISY | ui.sysconfig.SystemConfiguration.save | `GetSysConfFiles`, `GetSysConf` ×N | map §2.1 | no | **Daily-ops critical** |
| Restore ISY | ui.sysconfig.SystemConfiguration.loadSysConfiguration, autoupdate.UDUpdater | `ClearConfiguration`, `/file/mkdir`, `/file/upload…?load=n`, `Reboot` | map §2.2 | no | Destructive |
| Restore Devices | ui.UDMenuSystem (`REST_DEVICES`) | `RestoreDevicesFromNodes` (flag = link option) | named | no | Rewrites every Insteon device's link table from ISY |
| Restore Modem (PLM) | ui.UDMenuSystem (`RPLMDM`) | `ReplaceModem` | doc | no | After PLM replacement |
| Delete Modem (PLM) | ui.UDMenuSystem (`RMVMDM`) | `RemoveModem` | doc | no | Destructive |
| Automatic Writes to Devices (toggle) | ui.UDMenuSystem (`BATCHON`/`BATCHOFF`) | `SetBatchMode` | doc | no | Queue vs immediate device writes |
| Automatic Writes to Battery Powered Devices (toggle) | ui.UDMenuSystem (`BDWMON`/`BDWMOFF`) | `SetBatteryDeviceWriteMode` | doc | no | |
| Enable/Disable Internet Access [name] | ui.UDMenuSystem (`INT1:`/`INT0:`) | `InternetAccess` | doc | no | UPnP port mapping; shows external URL |
| Themes > Font Size, Theme Color, Theme Style, Reset To Default | common.ui.UD2ThemeManager | none | ui | no | Local preference |
| Exit | ui.UDMenuSystem (`EX`) | none | ui | n/a | |
| Reboot | ui.UDMenuSystem (`REBT`) | `Reboot` | doc | yes | |

### 1.3 Menu bar: Link Management (Insteon "device" menu)

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Start Linking | ui.UDMenuSystem (`LNKB`), ui.UDMenuSystem$UDLinkDialog | `DiscoverNodes` (flag = link option) | named | no | **Daily**: add devices by pressing their set button |
| Linking In Progress dialog / New Insteon Devices table (Status, Address, Type) / Finish | client.ui.link.InsteonNewDeviceDialog, InsteonNewDeviceTableModel | Device Linker events (control `_20`, udievnts.xsd), `CancelNodesDiscovery` | named | no | Shows "To be Added / Adding / Added / Add Failed" |
| New Device Errors dialog | client.ui.link.InsteonNewDeviceErrorDialog | none | ui | no | |
| Link a ControLinc / Link a RemoteLinc | client.ui.UDClientApplet (`LASC`, `LASR`) | opens New INSTEON Device dialog with type preselected → `AddNode` | doc | no | Legacy remotes |
| Link a RemoteLinc 2 > Switch / 4-Scene Keypad / 8-Scene Keypad | client.ui.UDClientApplet (`LASR2:1/4/8`) | `AddNode` | doc | no | Mini Remotes |
| Link a Sensor > Hidden Door Sensor / Open/Close Sensor / Leak Sensor / Motion Sensor / Motion Sensor II | client.ui.UDClientApplet (`LASHDS`…`LASMSII`) | `AddNode` (battery device must be awake) | doc | no | **Daily** for sensor installs |
| Add Button to IRLinc Receiver / Transmitter | client.ui.UDClientApplet (`LASIRX`, `LASITX`) | `SetDeviceLinkMode`, `DiscoverNodes`, `CancelNodesDiscovery` | named | no | Rare |
| Add Sensor to EZSnSRF / Add X10 Device to EZX10RF | client.ui.UDClientApplet (`LASEZS`, `LASEZX`) | `SetDeviceLinkMode`, `DiscoverNodes` | named | no | Rare (Smartenit) |
| Advanced Options (Configure INSTEON Messaging: i1 Only / Automatic / Device Reported) | client.ui.AdvancedOptionsDialog | `DeviceSpecific` `G_IEO` / `S_IEO` | named | no | Power-user |
| New INSTEON Device (or INSTEON/A10/X10 Device) | ui.tree.UDTreeNode$DeviceOperationsDialog (`ANN:`) | `AddNode` (address, name, type, flag) | doc | no | **Daily**: add by address. Fields below |
| — Address / Name / Device Type ("Auto Discover" + ~200 models) | client.ui.DeviceTypeList | none | ui | no | Model list in `udi.insteon.InsteonNLS` |
| — Link option: Remove existing links / Add devices found in links and remove existing links / Add devices found in links and keep existing links | ui.UDLinkOptions, UDClientApplet.getLinkOptions | `AddNode` / `DiscoverNodes` flag | doc | no | |
| New Scene | ui.UDMenuSystem (`ANG`) → UDTreeNode dialog | `AddGroup` | doc | no | **Daily** |
| Module driver submenus (Z-Wave, Zigbee/RCS, Brultech, EM3, GNC, Lutron, NCD) | ui.driver.*ProductDriver.refreshDeviceMenuItems | see §6 | — | no | module/hardware-dependent |

### 1.4 Menu bar: Tools

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Trend (Chart) | ui.report.ReportGenerator, TimeSeriesChart | `GetReport` | named | no | Charts the activity log locally |
| Log | ui.report.ReportThread | `GetReport` → local file (Control, Value, Time, User, Log Type) | named | no | **Useful**: device activity history |
| Clear Log | ui.UDMenuSystem (`RH`) | `ResetReport` | named | no | |
| Error Log | ui.report.ErrorGenerator | `GetErrorLog` → table (Time, User, Code, Message) saved as txt | named | no | **Useful** for troubleshooting |
| Clear Error Log | ui.UDMenuSystem (`RESET_ERROR_LOG`) | `ResetErrorLog` | named | no | |
| Generate Topology | ui.UDTopologyGenerator, client.ui.InsteonTopologyGenerator | `GetNodeProps` per node; output HTML (Name, Address, Location, Is Load, Relationships, Type, Spoken, Notes, Scenes) | map §3.2 | no | Documentation export |
| Diagnostics > Event Viewer | ui.UDEventViewer | subscription stream; `GetDebugLevel`/`SetDebugLevel` | doc | no | **Useful**. See §5.1 |
| Diagnostics > System Status | ui.UDMenuSystem (`FSST`) | `GetFSStat`, `GetStartupTime` | map §5.5 / doc | partial | Startup time, disk total/free/used |
| Diagnostics > Debug > Subscription > Off / Error Only / Info / Detail | ui.UDMenuSystem.createDebugLevelMenu | none | ui | no | Console-side debug only |
| Diagnostics > PLM Info/Status | client.ui.Diagnostics | `DeviceSpecific` `G_PLM_INFO` | named | no | PLM address, firmware, connected |
| Diagnostics > Show PLM Links Table | client.ui.InsteonPLMNav | `DeviceSpecific` `G_PLM_ALL` | named | no | See §5.2 |
| Diagnostics > Show Device Links Table | client.ui.InsteonDevLinkNav | `DeviceSpecific` `G_DEV_ALL` | named | no | **Useful** link troubleshooting |
| Diagnostics > Show ISY Links Table | client.ui.InsteonISYLinkNav | `DeviceSpecific` `G_ISY_ALL` | named | no | |
| Diagnostics > Scene Test | client.ui.InsteonTest | `UDIService` group cmd + `DeviceSpecific` `DB` raw (op 4), results from events | named | no | Per-responder Succeeded/Failed |

### 1.5 Menu bar: Help

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| About | ui.UDMenuSystem (`ABT`) | `/desc`, `/rest/config` (features), internal/external URL | doc | partial | App's System page shows version info |
| UDI Wiki (Help Contents) / UDI Forum | client.ui.UDClientApplet | opens wiki/forum URLs | ui | no | Links only |
| Manage Modules | ui.ModuleManagement | UDI web `…/sales/modules/status?uuid=`, then `ManageModules`, `Reboot` | named | no | Licence sync |
| Purchase Modules | ui.ModuleManagement | opens UDI store URL | ui | no | |
| Request/Manage SSL Certificates | ui.UPnPClientApplet.requestSSLCertificate / installSSLCertificate | opens UDI SSL URL; install `UD.DCF` via `/file/upload/CONF/UD.DCF`, `Reboot` | map §0.2 | no | |
| Manually Upgrade [name] | ui.UDMenuSystem (`FUM:`), autoupdate.UDUpdater | `/file/upload…?load=n`, `Reboot <code>` | map §3.1 | no | Firmware upgrade from zip |
| Automatically Upgrade [name] To vX | ui.UDMenuSystem (`FUA:`), autoupdate.UDAutoUpdate | UDI `auto_update/updates_config`, then as above | map §3.1 | no | Prompts for backup first |

### 1.6 Toolbar (buttons on the menu bar)

| Item (tooltip) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Expand All / Collapse All / Sort | ui.UDMenuSystem (`E`, `C`, `S`) | none | ui | partial | Tree helpers |
| New Folder | ui.UPnPClientApplet.newFolder | `AddFolder` (Main), program folder (Programs) | doc | no | Context-sensitive |
| New Scene | `ANG` | `AddGroup` | doc | no | |
| New INSTEON Device | `ANN:` | `AddNode` | doc | no | |
| Start Linking | `LNKB` | `DiscoverNodes` | named | no | |
| Trend (Chart) | `H` | `GetReport` | named | no | |
| Open the Event Viewer | `EVTV` | events + `SetDebugLevel` | doc | no | |
| Automatic writes toggle (pending writes indicator) | `BATCH` | `SetBatchMode` | doc | no | |
| Battery writes toggle | `BDWM` | `SetBatteryDeviceWriteMode` | doc | no | |

### 1.7 Top-level tabs

| Tab | Sub-tabs | Built in | Notes |
|---|---|---|---|
| Main | left: device tree; right: view for the selected node (overview, device, scene, folder) | GUISystem, UPnPClientApplet.prepareViews | §2 |
| Programs | Summary, Details, Variables (Integer / State) and others | ui.views.TriggerView, ui.d2d.UDTriggerManager | §3 |
| Configuration | System, Emails/Notifications, IR (IR units), Elk, Electricity, Climate, Networking, Gas, Portals (each only when the module/hardware is present) | ui.views.SystemConfigurationView.start | §4, §6 |

## 2. Main tab

### 2.1 Device tree (left pane)

Shows: root "My Lighting"/network node, folders, devices (with sub-nodes such as KeypadLinc buttons), scenes with members (controller/responder icons). Supports multi-select and drag-and-drop. Class: ui.tree.UDTree, UDTreeNode, client.ui.InsteonCellRenderer.

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Drag device onto scene (Controller/Responder chooser "Confirm Add") | ui.tree.UDTree.drop, ui.u7.U7AddToGroupDialog / client.ui.InsteonMoveDialog | `MoveNode` (flag = controller/responder) | doc | no | **Daily** scene editing |
| Drag device/scene into folder | ui.tree.UDTree | `SetParent` | doc | no | |
| Select node → shows its panel on the right | ui.UPnPClientApplet.valueChanged | none | ui | yes | |

### 2.2 Right-click menu: device node

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Add to Scene ... ("Available Scenes", Controller/Responder) | ui.tree.UDTreeNode (`MoveTo`) | `MoveNode` | doc | no | **Daily** |
| Move to Folder ... / Remove from Folder | UDTreeNode (`MoveToFolder`, `RMVFF`) | `SetParent` | doc | no | |
| Query | UDTreeNode (`QA`) → queryAllLocation | `UDIService` QUERY on the device (inferred; REST `/rest/query/<addr>` is the documented equivalent) | doc | yes | |
| Rename (this device only / replace prefix of all associated / common prefix + suffixes / all associated) | UDTreeNode$DeviceOperationsDialog (`RN`) | `RenameNode` (per node) | doc | no | **Daily**. Bulk rename of KPL buttons is a nice touch |
| Disable / Enable | UDTreeNode (`DISABLE_NODE`/`ENABLE_NODE`) | `SetNodeEnabled` | doc | no | Stops ISY talking to a dead device |
| Group Devices / Ungroup Devices | UDTreeNode (`GROUP_DEVICES`), UPnPClientApplet.setDeviceGroupings | `SetParent` (sub-nodes under primary) | doc | no | Tree layout only |
| Delete | UDTreeNode (`RV`) → UPnPClientApplet.removeNode | `RemoveNode` | doc | no | **Daily** (factory-reset devices etc.) |
| Write Updates to Device | UDTreeNode (`WriteToDevice`) | `WriteDeviceUpdates` | doc | no | **Daily** when automatic writes are off / battery devices |
| Restore Device | UDTreeNode (`Restore`) | `RestoreDeviceFromNode` | named | no | **Daily-ish**: rewrite one device's links from ISY |
| Restore From Device | UDTreeNode (`RestoreFromDevice`) | `RestoreNodesFromDevice` | named | no | Rebuild ISY's view from the device |
| Replace [this] With > [compatible device] | client.ui.UDClientApplet.getReplaceableMenuItems (`RPN:`) | `ReplaceDevice` + update programs (`UDTriggerManager.replaceAllNodeReferences…` → program save §1.4) | doc + map | no | **Important** when a device dies |
| Restore Link between X and Controller | UDClientApplet.getRestoreLinkMenuItems (`RLR:`) | `RestoreLink` | named | no | Repair one link |
| Copy / Copy to All / Paste | UDTreeNode (`CP`, `CPA`, `PST`), ui.views.AbstractView.copy/paste | none found in 5.3.2 U7 views (inferred: legacy) | unk | no | Low |
| Start Linking / Finish Linking | UDTreeNode (`LNKB`/`ULNKB`) | `DiscoverNodes` / `CancelNodesDiscovery` | named | no | |
| Notes (Notes, Spoken, Location, Is Load) | ui.tree.UDNodePropertiesDialog (`PROPS`) | `GetNodeProps`; save `POST /file/sysupload/nodenotes/<addr>` | map §3.2 | no | Useful metadata |
| Diagnostics > Show Device Links Table / Show ISY Links Table / Query Insteon Engine | client.ui.Diagnostics | `DeviceSpecific` `G_DEV_ALL`, `G_ISY_ALL`, `Q_IEO` | named | no | |
| Advanced > PLM Communication (per-device "Communication to the PLM" profile) | client.ui.InsteonSceneProfilesDialog, SceneProfile* | `DeviceSpecific` `G_SP`/`G_CTL_SP`, `S_OL_SP`, `S_RR_SP`, `S_CLNRT_SP` | named | no | Power-user |
| Module node menus (Z-Wave > Synchronize, Remove/Replace Failed Node, Update Neighbors, Repair Links…) | ui.driver.zwave.ZWaveProductDriver.addNodeMenuItems | see §6 | — | no | module/hardware-dependent |

### 2.3 Right-click menu: scene node

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Query | UDTreeNode.queryAllGroup | `QueryAll`/`UDIService` QUERY on members (inferred) | named | yes | |
| Rename | UDTreeNode (`RN`) | `RenameGroup` | doc | no | |
| Delete Scene | UDTreeNode (`RV`) → UDControlPoint.removeGroup | `RemoveGroup` | doc | no | |
| Move to Folder ... / Remove from Folder | UDTreeNode | `SetParent` | doc | no | |
| Remove from Scene (on a member) | UDTreeNode (`Move`) → UPnPClientApplet.removeFromGroup | `RemoveFromGroup` | doc | no | **Daily** |
| Diagnostics > Scene Test | client.ui.Diagnostics.sceneTestMenu | see §1.4 | named | no | |
| Write Updates to Device / Restore Device (on member device) | as §2.2 | | | no | |

### 2.4 Right-click menu: folder and root nodes

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| New Folder | UDTreeNode (`NEW_FOLDER`) | `AddFolder` | doc | no | |
| New Scene / New INSTEON Device (root) | UDTreeNode (`AN`) | `AddGroup` / `AddNode` | doc | no | |
| Rename folder | UDTreeNode (`RN`) | `RenameFolder` | doc | no | |
| Rename network (root) | UDTreeNode (`RN`) | `RenameNetwork` | doc | no | |
| Delete Folder | UDTreeNode (`RV`) → UDControlPoint.removeFolder | `RemoveFolder` | doc | no | |
| Move to Folder / Remove from Folder (sub-folders) | UDTreeNode | `SetParent` | doc | no | |
| Query (root: all devices; folder: its devices) | UDTreeNode.queryAllRoot / queryAllLocation | `QueryAll` | named | yes | App has query all |
| Start Linking / Finish Linking (root) | UDTreeNode | `DiscoverNodes` | named | no | |

### 2.5 Root view: network overview

Shows: table of all devices (Name, Current State, Address, Type) with live status. Class: client.ui.InsteonOverviewView, ui.views.OverviewView, client.ui.InsteonGUI.setupOverviewGrid.

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Device table with live state | client.ui.InsteonOverviewView | nodes + events | doc | yes | |
| All On | InsteonOverviewView$AllOnOffListener | `UDIService` `DFON` to the root group | doc | no | Whole-house on |
| All Off | same | `UDIService` `DFOF` to root group | doc | no | **Useful** (whole-house off) |
| Query | ui.views.OverviewView$RefreshListener | `QueryAll` | named | yes | |

### 2.6 Device view (selected device or sub-node)

Shows: header (name, address, type, make/model), a status grid built from the node definition (`/rest/profiles` or built-in `I_NDEFS.XML`: Status, On Level, Ramp Rate, Temperature, Setpoints, Mode, Fan Mode, Humidity, Battery…), command buttons, parameter widgets, and the device's scene membership ("Is Controller for", "Is Responder to"). Class: ui.u7.locationView.U7LocationViewGeneric (+ ui.views.LocationView). In 5.3.2 the older `client.ui.InsteonGroupScenesView`/`InsteonLocationConfigurationView` are not instantiated.

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Command buttons without parameters: On, Off, Fast On, Fast Off, Brighten, Dim, Fade Up, Fade Down, Fade Stop, Query, Beep, Write Changes, Set Time, Arm, Disarm, Lock, Unlock, Reset Total Energy, Setpoint Up/Down | U7LocationViewGeneric.submitCommand | `UDIService` (`<control>CMD</control>`, node) | doc | partial | App has On/Off/Fast/Dim/Query; missing Fade, Beep, Write Changes, Set Time, Arm/Disarm, Lock/Unlock, Reset Energy |
| Parameterised commands: On (level), On Level (OL), Ramp Rate (RR), Backlight (BL), Beep (level), Heat/Cool Setpoint, Mode, Fan Mode, Max Duration, Calibrate Temperature, Siren duration/delay/tone | U7LocationViewGeneric.runWidgetCommand | `GET /rest/nodes/<addr>/cmd/<CMD>/<val>/<uom>[?p.uom=v]` | doc | partial | App has dim level; **missing local On Level / Ramp Rate / Backlight** (daily device setup), thermostat controls |
| Options | U7CustomInsteon.onOptionButton → client.ui.InsteonPropertiesDialog or direct dialogs | `DeviceSpecific` `GETPROPS`/`QRYPROPS`/`SETPROP` | named | no | See §5.3 |
| LED Brightness | client.ui.InsteonKPLBacklightDialog (KeypadLinc: On Level, Off Level) / InsteonSWLBacklightDialog (SwitchLinc/ToggleLinc) | `DeviceSpecific` `G_BL`/`S_BL` | named | no | Common setup task |
| Buttons Grouping (Mutually Exclusive Buttons) | client.ui.InsteonButtonGroups | `DeviceSpecific` `G_BG`/`S_BG` | named | no | KeypadLinc radio-button groups |
| Buttons Toggle Mode (Toggle / Non-Toggle On / Non-Toggle Off; All Toggle / All Non-Toggle) | client.ui.InsteonButtonToggleDialog | `DeviceSpecific` `G_BT`/`S_BT` | named | no | KeypadLinc |
| Schedule (thermostat weekly schedule: Morning/Daytime/Evening/Night, Heat/Cool °) | client.ui.VenstarPropertiesDialog | `DeviceSpecific` `GETPROPS`/`SETPROP`/`QRYPROPS` `SCHED` | named | no | Venstar adapter only |
| Anti-Theft Unlock / Users | ui.driver.zwave.* | see §6 | — | no | module/hardware-dependent (Z-Wave) |
| Scene membership list (Is Controller for / Is Responder to) | ui.views.LocationView | from node/group model | doc | no | Useful |

Insteon command set per node type (from the jar's `I_NDEFS.XML`, labels from `U7Global`/`U7Insteon` NLS): dimmers accept DON, DOF, DFON, DFOF, BRT, DIM, FDUP, FDDOWN, FDSTOP, QUERY, BEEP, OL, RR, BL, WDU; relays drop BRT/DIM/OL/RR; KeypadLinc buttons accept QUERY, BL, WDU; thermostats CLISPH, CLISPC, CLIMD, CLIFS, BRT/DIM (setpoint up/down), SETTIME; sirens ARM/DISARM; iMeter RESET; door lock DON/DOF (Lock/Unlock); motion sensor II CLITEMP (calibrate). 58 node definitions in total.

### 2.7 Scene view (selected scene, or a controller under a scene)

Shows: scene command buttons, a links table (Device, Action, Status, Folder, Link Type, Native Link, Responders), and an editor for the selected responder's settings. Class: ui.u7.links.U7GroupScenesView, U7LinksTableModel, U7LinkPanelMgr, U7LinkEditorsUpdatePanel.

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Scene command buttons (On, Off, Fast On, Fast Off, Brighten, Dim, Fade…) | U7GroupScenesView.addButtons/submitCommand | `UDIService` to group address | doc | yes | App has scene on/off/dim/fast |
| Links table (Device, Action, Status, Folder, Link Type, Native Link, Responders) | U7LinksTableModel | `GET /rest/links/groups/<scene>/controllers/<ctl>` | named | no | Shows what each controller does to each responder |
| Responder settings editor: On Level, Ramp Rate (dimmers); On Level (relays, FanLinc, motor); Heat/Cool setpoint, Fan, Mode (thermostats); Siren tone/duration/delay; Retries (advanced, `_ADV` linkdefs) | U7LinkEditorsUpdatePanel ("Update") | `GET /rest/links/groups/<scene>/controllers/<ctl>/responders/<rsp>/update/linkdef/<id>/cmd/<cmd>/<val>/<uom>…` | named | no | **Daily**: per-scene responder levels |
| Controller selector (scene itself or a controller device) | U7GroupScenesView.getSelectedCtlNode | none | ui | no | Different levels per controller |
| Header "Managed Scene" + path | U7GroupScenesView.refreshView | none | ui | partial | |
| (Legacy, not wired in 5.3.2) Apply Changes To All Devices, Copy Scene Attributes From, Show Advanced Properties | client.ui.InsteonGroupScenesView | `DeviceSpecific` `S_OL_SP`, `S_RR_SP`, `S_CLI*_SP` | named | no | Listed for completeness (inferred unused) |

Responder linkdefs in the jar (`I_LDEFS.XML`): I_DIMMER (OL, RR), I_MDIMMER (OL), I_RELAY (OL), I_FLM (OL), I_TSTAT (CLISPH, CLISPC, CLIFS, CLIMD), I_TEMPLINC (+CLIEMD energy save), I_SIREN_ALERT (DUR, DLY, TT), I_IRLINC_TX (Transmit), I_KP_BUTTON, controller-only defs; each with an `_ADV` twin adding CLNRT (retries).

### 2.8 Folder view

Shows: folder name/path; no own commands found (inferred: falls back to overview-style view). Class: ui.views.AbstractView ("Folder").

## 3. Programs tab

Built by `ui.views.TriggerView` (loads with progress steps "Variables", "Widgets"), UI in `ui.d2d.UDTriggerUI` + `ui.d2d.UDTriggerManager`, sub-tabs added in `UDTriggerManager.initValues`: **Summary**, **Details**, **Variables** (Variables only when `ProductInfo.isVariablesEnabled`). Program data: download `GetAllD2D` (console-protocol §1.1), status `GetAllD2DStatus` (§1.2), live updates via event control `_1` (§1.2). Class names below are relative to `com.universaldevices`.

### Programs > Summary sub-tab
Shows: a sortable table of every program (folders hidden unless they have conditions) with live status.

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Table columns: (icon), Name, Enabled, Run At Startup, Activity, Status, Path, Last Run Time, Last Finish Time, Next Scheduled Run, ID | ui.d2d.UDTriggerSummaryTableModel | `GetAllD2DStatus` (§1.2); REST `/rest/programs` has same fields | map | partial | daily. Activity = Idle / Running 'Then' / Running 'Else' / - Not Loaded - / - Not Saved -; Status = True/False. Column widths/order persisted locally |
| "Click Column Heading to Sort" | ui.d2d.UDTriggerManager | none | ui | no | client-side sort |
| Action combo (- Choose - / Enable / Disable / Run (If) / Run Then / Run Else / Stop / Enable Run At Startup / Disable Run At Startup) + "Apply" ("All Selected") | ui.d2d.UDTriggerUI, UDTriggerManager.summaryActionCommand | `D2DCommand` id 0, cmd `<enable />` etc. + `<mask>` of all selected ids (mask encoding §1.4) | named | no | daily; multi-select bulk action. Single-id form = REST `/rest/programs/<id>/<cmd>` (doc) |
| "Refresh" | UDTriggerManager.summaryActionRefresh | `GetAllD2DStatus` | map | no | daily |
| "Edit" (also double-click) | UDTriggerManager.summaryActionEdit | none | ui | no | jumps to Details with program selected |

### Programs > Summary right-click menu
Shows: context menu on selected row(s) (`ui.d2d.UDTriggerSummaryPopupMenu`).

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Edit | ui.d2d.UDTriggerSummaryPopupMenu | none | ui | no | daily |
| Enable / Disable | same → UDTriggerManager.summaryActionCommand | `D2DCommand` `<enable />`/`<disable />` + mask | named | partial | daily (app has single-program enable) |
| Run (If) / Run Then / Run Else / Stop | same | `D2DCommand` `<runif />` `<runthen />` `<runelse />` `<stop />` + mask | named | partial | daily (app has single run/stop) |
| Enable Run At Startup / Disable Run At Startup | same | `D2DCommand` `<runAtReboot />` / `<notRunAtReboot />` + mask | named | no | admin; REST `/rest/programs/<id>/runAtReboot` (doc) |
| Find/Replace | UDTriggerManager.searchReplace | none (opens dialog) | ui | no | power-user |
| Refresh | UDTriggerManager.summaryActionRefresh | `GetAllD2DStatus` | map | no | daily |

### Programs > Details sub-tab: program tree and buttons
Shows: left = folder/program tree rooted at "My Programs" with status icons; right = editor for the selected program.

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Program tree (drag-and-drop to move between folders, inline rename) | ui.d2d.UDTriggerTree | none until Save Changes (changes `<parent>`) | ui | partial | daily. Names may not contain `\ < > &` |
| "New Program" | UDTriggerUI / UDTriggerTree.addNewNode | none until save; client allocates id (§1.5) | map | no | daily. Error "Max triggers allocated" at 2048 |
| "New Folder" (also main toolbar New Folder when on this tab) | UDTriggerTree.addNewNode, ui.views.TriggerView.newFolder | none until save | map | no | admin |
| "Save Changes" | UDTriggerManager.saveChangedTriggersTask | `D2DCommand setKey` → `POST /program/upload/<hex>?key=` → `D2DCommand <enable/> or <disable/>`, `<runAtReboot/> or <notRunAtReboot/>` → `D2DCommand <delete /><mask>` → `<broadcast /><setKey>` | map | no | daily for editing (§1.4). Progress "Save Programs", "No Changes to Save" |
| "Undo Changes" | UDTriggerManager.undoChangedTriggers | `GetAllD2D` reload | map | no | daily |
| Expand All / Collapse All (main toolbar) | ui.views.TriggerView | none | ui | no | — |
| "Enabled" checkbox | UDTriggerManager.triggerIsEnabledChanged | sent at Save Changes (`<enable />`/`<disable />`) | map | no | daily |
| Program title "Program Content for '<name>'" / "No Current Program" | ui.d2d.UDTriggerTitle | none | ui | no | — |
| Program content list (If / Then / Else lines, selectable, paren lines) | UDTriggerManager.buildTriggerContent | none | ui | partial | daily; text form of program XML (§1.3) |
| "Move Line Up" / "Move Line Down" | UDTriggerManager.moveTriggerContentEntry | none until save | ui | no | power-user |
| "Remove Line" | UDTriggerManager.removeTriggerContent | none until save | ui | no | daily |
| "Add And ( .. )" / "Add Or ( .. )" | UDTriggerManager.addConjunction | none until save | ui | no | power-user; emits `<paren>` + `<and />`/`<or />` (§1.3) |
| "Show Paren Lines" | UDTriggerManager.showLinesChanged | none | ui | no | display only |
| Edit-card selector: "Schedule" / "Condition" / "Action" / "Comment" | UDTriggerManager.changeEditCard | none | ui | no | daily |
| "Add to ' If '" | UDTriggerManager.addProgramEntry | none until save | ui | no | daily (schedule/condition) |
| "Add to ' Then '" / "Add to ' Else '" | UDTriggerManager.addProgramEntry | none until save | ui | no | daily (actions) |
| "Update" | UDTriggerManager.updateProgramEntry | none until save | ui | no | daily; replace selected line |
| Comment card: "Enter a comment for this program" text + apply | UDTriggerManager.updateComment | saved in `<comment>` (§1.3) | map | no | admin |
| Folder conditions (folder selected: If-only editor) | UDTriggerManager, UDTrigger (`<folder />`) | upload same as program (§1.3) | map | no | power-user; folder gates its programs |
| Hidden: renaming a program to ">>AdminExt" or ">>debug N" toggles admin/debug flags | UDTriggerTree.treeNodesChanged | none | ui | no | ignore (easter egg) |

### Programs > Details: program tree right-click menu
Shows: context menu on a program or folder in the tree (`ui.d2d.PopupMenu`; Delete key = delete, rename key (inferred F2) = rename).

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Status | ui.d2d.PopupMenu → UDTriggerManager.switchToSummaryTab | none | ui | no | — |
| Status Icons ▸ Folders Only / Simple / Detailed | ui.d2d.PopupMenu | none (stored in local state file) | ui | no | display pref |
| New Folder / New Program | PopupMenu → UDTriggerManager.addNewFolder/addNewTrigger | none until save | map | no | daily |
| Rename | UDTriggerManager.renameTreeNode | none until save (`<name>`) | map | no | daily |
| Copy | UDTriggerManager.copyCurrentProgram | none until save; new program "<name> Copy" with new id | map | no | admin |
| Copy Folder ("Copy Tree" confirm) | UDTriggerManager.copyCurrentSubtree | none until save; copies whole subtree | map | no | admin |
| Delete ("Confirm Delete"; folder deletes contents) | UDTriggerTree.removeSelectedNode | at save: `D2DCommand <delete /><mask>` (§1.4) | map | no | daily |
| Run (If) / Run Then / Run Else / Stop | PopupMenu.addProgramSettingsMenu → triggerActionCommand | `D2DCommand` `<runif />` etc. with `<id>` | map | yes | daily (app has) |
| Enable / Disable | same | `D2DCommand` `<enable />`/`<disable />` | map | yes | daily (app has) |
| Import (file, "Select Import File") | UDTriggerManager.importProgram/importFile | none until save; parses `<d2d>` XML | ui | no | admin; backup/share programs |
| Export (file, "Save File To ...") | UDTriggerManager.exportProgram | none; writes subtree as `<d2d>` XML | ui | no | admin |
| Import From Clipboard | UDTriggerManager.importFromClipboard | none until save | ui | no | admin |
| Export To Clipboard | UDTriggerManager.exportProgram(clipboard) | none | ui | no | admin |
| Find/Replace | UDTriggerManager.searchReplace | none | ui | no | power-user |
| Copy to Clipboard (printable text of program) | UDTriggerManager.copyToClipboard | none | ui | no | sharing on forums |
| Copy Folder to Clipboard (printable) | UDTriggerManager.copyPrintableFolderContentToClipboard | none | ui | no | — |

### Program editor: Schedule card ("Add to ' If '")
Shows: time-based condition builder (`ui.d2d.UDTriggerSchedule`, choosers `UDDateTimeChooser`, `UDTimeOffsetChooser`, `UDTimeChooser`). XML `<schedule>` (§1.3).

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Start mode "Time is" / "From" | UDTriggerManager.ftStartStopChanged | `<at>` / `<from>` | map | no | daily |
| End mode "To" / "For" (duration h/m/s) | same | `<to>` / `<for>` | map | no | daily |
| Time type: Time / Sunrise / Sunset / Last Run (of a program) | ui.d2d.UDDateTimeChooser | `<time>`, `<sunrise>±s`, `<sunset>±s`, `<lastruntime><refid>` | map | no | daily; sunrise/sunset need location set |
| Day offset: Today / Tomorrow / In 2..6 days (for "To") | UDDateTimeChooser | `<day>` (inferred) | map | no | — |
| Date (yyyy/MM/dd) vs "Time only" checkbox | UDTriggerManager.ftTimeOnlyChanged | `<date>` | map | no | one-off dated schedules |
| "Daily" | UDTriggerUI | `<daily />` | map | no | — |
| "On Weekdays:" Sunday..Saturday + "All" | UDTriggerManager.allWeekdaysCheckBoxChanged | `<daysofweek>` | map | no | daily |
| Offset chooser "+/- h m s" (before/after sunrise/sunset) | ui.d2d.UDTimeOffsetChooser | seconds offset | map | no | — |
| Conjunction "And" / "Or" | UDTriggerUI.scheduleConjunctionComboBox | `<and />`/`<or />` | map | no | — |

### Program editor: Condition card ("Add to ' If '")
Shows: condition-type combo (list built in `UDTriggerManager.initValues` + `setConditionType`), then node/value/operator widgets.

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Status (node status is / is not / < / <= / > / >= value) | ui.d2d.UDTriggerConditionCustomTypeU7Cmd, ui.u7.U7ConditionPanel | XML `<status id node op><val uom prec>` | map | no | daily |
| Control (node "is switched"/"is not switched" command, e.g. On/Off/Fast On) | UDTriggerConditionCustomTypeU7Cmd | XML `<control op node id>` | map | no | daily |
| Comment | ui.d2d.UDTriggerConditionCustomTypeComment | `<comment>` | map | no | — |
| Status (Old) / Control (Old) (only when `d2d.supportOld`) | ui.d2d.UDTriggerCondition | legacy XML | unk | no | legacy; skip |
| Program (program is True / False) | UDTriggerCondition, UDTriggerDevice | `<triggerref><refid>..</refid><true /> or <false />` | map | no | daily (inferred shape, §1.3) |
| X10 (house/unit/command "is received"/"is not received") | ui.d2d.UDX10Message | `<x10><hc/><uc/><cc/><op/></x10>` | map | no | module/hardware-dependent: A10/X10 (not installed) |
| Variable (Integer/State var compared to Number or another Variable) | ui.d2d.UDTriggerConditionCustomTypeVar, UDTriggerVarOpExpr | `<var id type><op><val>` or `<var/>` | map | no | daily |
| IR (code Pressed / Double Pressed / Held / Released) | ui.d2d.UDTriggerConditionTypeIr | `<ir><code><op><control>` (PRE/PRE2/HLD/REL); codes from `/CONF/IR.CFG` via `GetSysConf` | map | no | hardware-dependent: IR receiver (this unit has IR) |
| Module ▸ OpenADR: Price / Status / Mode | ui.d2d.UDTriggerConditionTypeModule | `<inet>` condition (§1.3 "Others") | named | no | module-dependent: OpenADR (installed) |
| Module ▸ Climate: Temperature, Humidity, Pressure, Dew Point, Wind, Rain, Snow, Light, Coverage/Intensity/Condition (+24h/Tomorrow variants), Evapotranspiration / Irrigation Requirement / Water Deficit Yesterday | UDTriggerConditionTypeModule | `<inet>` | named | no | module-dependent: Weather/Irrigation (not installed) |
| Module ▸ Electricity: Number of Channels, Utilization, Accumulated Power, Voltage, Polarized Utilization, Current | UDTriggerConditionTypeModule | `<inet>` | named | no | module-dependent: Electricity Monitor (not installed) |
| Module ▸ Flex Alert: Status (Old) | UDTriggerConditionTypeModule | `<inet>` | named | no | module-dependent: FYP (legacy) |
| Module ▸ Utility - Meter / Demand Response / Message / Price (meter status flags, summation tiers, demand, criticality, offsets, setpoints, importance, tier, price) | UDTriggerConditionTypeModule | `<inet>` | named | no | module/hardware-dependent: AMI/SEP meter (AMI module installed, needs Zigbee radio) |
| Elk: Area (Alarm/Arm Up/Armed State), Zone (Status/Physical Status/Voltage/Temperature), Keypad (Key Action/Key LED/Temperature/Access Code), Output Status, Thermostat (Temp/Setpoints/Humidity/Mode/Fan/Hold), System | ui.d2d.UDTriggerConditionCustomTypeElk | `<elk>` | named | no | module-dependent: ELK (not installed) |
| Operator combo, node combo, value combo, conjunction "And"/"Or" | UDTriggerUI | part of XML | map | no | — |

### Program editor: Action card ("Add to ' Then '" / "Add to ' Else '")
Shows: action-type combo (`UDTriggerManager.setResponseTypeComboBox` + `initValues`).

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Your Devices ("Set '<node>' <command> [params]", node commands from nodedefs incl. Query, Beep, Backlight, etc.) | ui.d2d.UDTriggerResponseTypeU7Cmd, ui.u7.U7CmdPanels | `<cmd id node><p><val>` | map | no | daily |
| Adjust Scene ("In Scene … Set Controller … To <level/ramp>") | ui.d2d.UDTriggerResponseTypeU7AdjustScene | `<lp group><ctl id><rsp>` | map | no | power-user (changes scene responder levels from a program) |
| Send X10 | ui.d2d.UDX10Message (response) | `<x10>` | map | no | module/hardware-dependent: A10/X10 |
| Notify ("Send Notification to All" / to '<group>', content Default / '<custom>') | ui.d2d.UDTriggerResponseNotify | `<notify content>GROUP</notify>`; groups `/CONF/MAIL/NOTIF.CFG`, content `NTCLIST.CFG` (§4.3) | map | no | daily (alerts) |
| Program ("Run Program (If)/(Then Path)/(Else Path)", "Stop program", "Enable/Disable Program", "Set Program … To Run/Not Run At Startup") | ui.d2d.UDTriggerResponseTrigger | `<runif>` `<runthen>` `<runelse>` `<stop>` `<enable>` `<disable>` `<rebootrun>` `<rebootnotrun>` | map | no | daily |
| Wait (h/m/s, "Random") | ui.d2d.UDTriggerResponseWait | `<wait>DUR[<random />]` | map | no | daily |
| Repeat "Every" / "For" (times) / "While", "Random" | ui.d2d.UDTriggerResponseRepeat | `<repeat><every>` / `<for><times>` | map | no | daily ("While" shape unk) |
| Comment | ui.d2d.UDTriggerResponseTypeComment | `<comment>` | map | no | — |
| Variable (ops: =, +=, -=, *=, /=, %=, &=, OR-assign (\|=), ^=, = Random, Init To; RHS Number / Variable / node Status / node Option / System value) | ui.d2d.UDTriggerResponseTypeNumVar, NCA, UDTriggerVarParam* | `<var id type><op>EQ/ADD=/…/INIT</op><val> or <var> or <status> or <sysval>` | map | no | daily (RHS status/sysval shapes named) |
| Networking ▸ Resource / Wake On LAN | ui.d2d.UDTriggerResponseTypeNet | `<net><cmd>6 or 5</cmd><parm>ID</parm>`; lists from `/CONF/NET/RES.CFG`, `WOL.CFG` (§4.1, §4.2) | map | no | module-dependent: Networking (installed) |
| System ▸ Electricity Demand/Price Alert | ui.d2d.UDTriggerResponseTypeSys | `<sys><cmd>` | named | no | module-dependent: OpenADR (installed) |
| SmartMeter ▸ Send Message Confirmation / Notify Message to All / Send User Override Opt-In / Opt-Out | ui.d2d.UDTriggerResponseTypeSmartMeter | `<zsm>` | named | no | module/hardware-dependent: SEP meter |
| Irrigation ▸ Reset Variables / Cycle Complete | ui.d2d.UDTriggerResponseTypeIrrigation | `<irr>` | named | no | module-dependent: Irrigation (not installed) |
| Elk ▸ Area (Arm Away/Stay/Night/Vacation…, Disarm, Bypass/Unbypass, Query), Zone, Keypad (Display Text on Keypads, Beep, Off Timer), Output On/Off, Thermostat (mode/fan/hold/setpoints), Audio (power, source, volume, play…), Speak (Word/Phrase) | ui.d2d.UDTriggerResponseTypeElk2, UDTriggerResponseElkThermostat/Audio/Speak | `<elk>` `<elktstat>` `<elkaudio>` `<elkspeak>` | named | no | module-dependent: ELK (not installed) |
| (Parser-only, not offered) Update Node Status, legacy Adjust Scene `<ldp>` | ui.d2d.UDTriggerResponseTypeU7UpdateNodeStatus, UDTriggerResponseTypeAdjustScene | read/write only | unk | no | preserve on round-trip |

### Find/Replace in Programs dialog
Shows: `ui.d2d.UDTriggerSearchReplace` ("Find/Replace in Programs"), from tree/summary menus.

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Search type: Raw Text / Your Devices / Scene / X10 / Program / (each condition type that supports search) | ui.d2d.UDTriggerSearchReplace | none | ui | no | power-user |
| "Find" / "Replace with" fields, "Expression" (regex) checkbox | same | none | ui | no | — |
| "   Find   " (selects matches in Details or Summary) | same | none | ui | no | — |
| "Replace in Selected" / "Replace in Selected Programs" / "Replace in All Programs" / "Replace in All in Folder" | same | none until Save Changes | ui | no | e.g. swap a replaced device everywhere |
| "Close" | same | none | ui | no | — |
| (Also used by Replace Device: replace all node references in programs) | UDTriggerManager.replaceAllNodeReferences | none until save | ui | no | called from device-replace flow (main tab) |

### Programs > Variables sub-tab
Shows: `ui.variables.UDVariables` with tabs **Integer** and **State**, each a `UDIntVariablesPanel` table. Names list = `/CONF/INTEGER.VAR` / `/CONF/STATE.VAR` (§4.3 bonus); values via `GetVariables`; updates via event `_1` action 6 (value) / 7 (init) (udievnts.xsd).

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Columns: ID, Name, Init, Value, Prec, Last Changed | ui.variables.UDIntVariablesTableModel | `GetVariables <type>` | doc | yes | daily (app has view) |
| Edit Value cell | UDIntVariablesTableModel.setValue | `SetVariable <id><type><val>` | doc | yes | daily (app has set) |
| Edit Init cell | UDIntVariablesTableModel.setInitValue | `SetVariable … <flag>1</flag>` (flag not in WSDL); REST `/rest/vars/init/<type>/<id>/<val>` | named | no | admin |
| Edit Name cell (validated: letters, digits, `_` `.`, not starting with digit) | UDIntVariablesTableModel.renameVariable | saved with Save (list file) | map | no | admin |
| Prec column / "Change Precision" (0-8) | UDIntVariablesTableModel.setPrec | saved in list file `prec` attr | map | no | admin (5.x decimal vars) |
| "Refresh Values" | UDIntVariablesPanel.refreshVariableValues | `GetVariables` | doc | partial | daily |
| "Add" | UDIntVariablesPanel.addVariable | none until Save (client picks next id) | ui | no | admin |
| "Delete" ("Delete Selected Variables?") | UDIntVariablesPanel.removeSelectedVariables | saves list immediately: `POST /file/upload/CONF/INTEGER.VAR or STATE.VAR` | map | no | admin |
| "Save" | UDIntVariablesPanel.saveVariables → UDManagedContentList.saveContentList | `POST /file/upload/CONF/<INTEGER or STATE>.VAR` (with processing) | map | no | admin |
| "Reload" | UDIntVariablesPanel.reloadVariables | `GetSysConf /CONF/<…>.VAR` + `GetVariables` | map | no | admin |
| Right-click: Align Values on Decimal Point, Shade decimal value, Change Precision, Add, Remove, Save, Refresh, Reload | UDIntVariablesTableModel$MyPopupMenu | as above | map | no | display prefs are ui |

## 4. Configuration tab

Built by `ui.views.SystemConfigurationView.start()`. A sub-tab strip; each sub-tab is refreshed from the controller when it is selected (`SystemConfigurationView$6`). Proto legend: `doc` = action in udiws30.ws / UDI-published REST; `map` = described in console-protocol.md; `named` = call or URL found in bytecode, payload not mapped; `ui` = client-side only; `unk` = not identified.

### Sub-tab strip
Shows: the Configuration sub-tabs; module tabs appear only when the matching feature is enabled (`ProductInfo.isXxx`).

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| System | ui.views.SystemConfigurationView | refresh: GetSystemTime, GetSystemOptions, GetNetworkConfig | doc / named | no | admin; always shown |
| Emails/Notifications | ui.sysconfig.notifications.NotificationsTab | see below | doc / map | no | admin; always shown |
| IR | ui.ir.IRConfigPanel | (covered in modules section) | - | no | module/hardware-dependent: IR (this unit has IR) |
| Elk | ui.elk.UDElkMainConfigPanel | (modules section) | - | no | module/hardware-dependent: Elk (not installed) |
| Electricity | ui.modules.electricity.ElectricityModulePanel | (modules section; includes FYP / Flex Your Power, `/CONF/FYP.CFG`) | - | no | module/hardware-dependent: OpenADR/AMI (installed) |
| Climate | ui.modules.climate.ClimateConfigPanel | (modules section) | - | no | module/hardware-dependent: Weather (not installed) |
| Networking | ui.modules.net.NetModulePanel | see below | map | no | module/hardware-dependent: Networking Module (installed) |
| Gas | ui.modules.gas.GasConfigPanel | (modules section) | - | no | module/hardware-dependent: Gas Meter (not installed) |
| Portals | ui.sysconfig.portals.PortalConfigPanel | see below | named | no | module/hardware-dependent: Portal Integration - UDI (installed) |
| (System tab also embeds ELK and Zigbee coordinator config panels when supported) | ui.securitysystem.ELKConfigPanel, ui.sysconfig.zigbee.ZigbeeConfigPanel | (modules section) | - | no | module/hardware-dependent |
| Bottom bar Save / Restore Defaults / Reload (cmds AN/DN/RL) | SystemConfigurationView.getOps | IR config only (`/CONF/IR.CFG`) | - | no | visible on the IR tab only; module/hardware-dependent: IR |

### System > Clock
Shows: controller date/time with location name, DST state and rule, 24-hour flag; sunrise/sunset in the status bar. A background thread (`ClockUpdater`) polls the clock.

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Clock display "time [location]" | SystemConfigurationView.updateDT / $ClockUpdater | GetSystemTime (poll) | doc | no | daily-visible |
| Sunrise / Sunset (status bar) | SystemConfigurationView.updateDT | from GetSystemTime reply (inferred) | doc | no | daily-visible |
| Manually Adjust the Clock | SystemConfigurationView (cmd ADT) -> ui.datetime.ScheduleAndTimeConfiguratorDialog "Adjust Date & Time" (Ok/Cancel) | GetSystemTime, then SetSystemTime (`NTP, TMZOffset, DST, DSTRule, Lat, Long, IsMilitary`) | doc | no | admin |
| Synchronize the Clock with Computer's Time | SystemConfigurationView (cmd HADT) | SetSystemTime with PC time | doc | no | admin |
| Change Location (button text shows current location) | SystemConfigurationView (cmd CL) | opens Location dialog | ui | no | admin |
| Daylight Saving (checkbox; text shows "Region [rule]" or Off) | SystemConfigurationView.updateDT | display of GetSystemTime DST (inferred read-only) | doc | no | admin |
| 24 Hr. Format | SystemConfigurationView (cmd MILITARY) | SetSystemTime `IsMilitary` | doc | no | admin |
| NTP Server (text) | SystemConfigurationView.getNTPPanel | saved via SetNTPOptions `NTPHost` | doc | no | admin |
| Enable (NTP) | getNTPPanel | SetNTPOptions `NTPEnabled` | doc | no | admin |
| Synchronize every (Hour): | getNTPPanel | SetNTPOptions `NTPInterval` | doc | no | admin |
| NTP status icon (active / error) | refreshFromOptions | GetSystemOptions `NTPActive` | doc | no | admin |
| Save (NTP) | SystemConfigurationView$11 -> setSystemOptions | SetNTPOptions (SystemOptions XML) | doc | no | admin |
| Synchronize Now | SystemConfigurationView$9 | SynchWithNTS, then GetSystemTime | doc | no | admin |

### Location dialog ("Choose")
Shows: list of cities, DST rule, GMT offset, latitude/longitude. Opened by Change Location.

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| City list (incl. "Custom Location") | SystemConfigurationView$GeoLocationsList | plain GET `/WEB/LATLONG.XML` from the controller web root | named | no | admin; a copy is also in the jar (`common/datetime/LATLONG.XML`) |
| Daylight Saving Rule (combo, tooltip = rule description) | $GeoLocationDialog | list from jar `common/datetime/DSTRules.XML`; id sent as `DSTRule` | ui | no | admin |
| Timezone Offset (GMT) | $GeoLocationDialog | SetSystemTime `TMZOffset` | doc | no | admin |
| Lat / Long (validated) | $GeoLocationDialog | SetSystemTime `Lat`, `Long` | doc | no | admin; drives sunrise/sunset |
| Locate Me | ui.views.IPLocationView "Locate Me" (IP Address, City?, State/Region, Zipcode, Country, Lat, Long, Timezone Offset, Daylight Saving) | third-party IP-geolocation web services, not the controller | ui | no | obsolete external services; replace with browser geolocation |
| DST rule mismatch confirmations | SystemConfigurationView.validateDSTRule | UDNLS `DST_RULE_*` messages | ui | no | admin |
| OK | SystemConfigurationView.configureGeoLocationTime | SetSystemTime | doc | no | admin |

### System > System (options panel)
Shows: global controller options (`SystemOptions` XML).

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Preferred Measurement System (USCS (United States) / Metric / British Imperial) | SystemConfigurationView.getProgramsPanel | `MSys` in SetSystemOptions | named | no | admin |
| HTML Role (Read Only / Basic / Advanced / Admin) | getProgramsPanel | `HTMLRole` | named | no | admin; role of the built-in web UI |
| Query at Restart | getProgramsPanel | `QueryOnInit` | named | no | admin |
| Wait while busy reading | getProgramsPanel | `WaitBusyReading` | named | no | power-user |
| Send compact notifications | getProgramsPanel | `CompactEmail` | named | no | admin |
| Catch up schedules at Restart | getProgramsPanel | `PCatchUp` | named | no | admin |
| Missed Schedule Grace Period (m:s) (two spinners) | getProgramsPanel | `PGracePeriod` (seconds) | named | no | admin |
| Save | SystemConfigurationView$5 -> setSystemOptions | **SetSystemOptions** (full SystemOptions XML; read side GetSystemOptions is doc). WSDL only has the subsets SetNotOptions / SetProgramOptions / SetNTPOptions | named | no | admin |
| Reboot | SystemConfigurationView$4 | confirm, Reboot, console closes | doc | yes | admin (our app has reboot) |

### System > Network Settings
Shows: controller LAN interface and web-server ports (`ui.sysconfig.NetworkConfiguration`, titled "Network Settings"; placed on the System tab (inferred from `start()`)).

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| (load) | NetworkConfiguration.refresh | **GetNetworkConfig** (`<NetworkConfig><Interface isDHCP isUPnP><ip/><mask/><gateway/><dns/></Interface><WebServer><httpPort/><httpsPort/></WebServer><ClientSecurity/><ServerSecurity/><Options chunked/>`) | named | no | admin |
| Automatic (DHCP) | NetworkConfiguration | NETWORK.CFG `Interface@isDHCP` | named | no | admin; disables the 4 IP fields |
| IP Address / Subnet Mask / Gateway / DNS | NetworkConfiguration (validated) | `ip`, `mask`, `gateway`, `dns` | named | no | admin |
| UPnP | NetworkConfiguration | `Interface@isUPnP` | named | no | admin |
| Http Port / Https Port | NetworkConfiguration | `WebServer/httpPort`, `httpsPort` | named | no | admin |
| Chunked Encoding (Default / On / Off) | NetworkConfiguration | `Options@chunked` | named | no | power-user |
| Save | NetworkConfiguration$1 | `POST /file/upload/CONF/NETWORK.CFG` (processed, op 1; console-protocol §0.2) with NetworkConfig XML, then reboot prompt | map | no | admin; risky (can lose connectivity) |
| TLS Client/Server security (protocol, strength, verifyPeer) | device.model.NetworkConfig | read and written back unchanged in NETWORK.CFG; no editor in 5.3.2 | named | no | no UI |

### Emails/Notifications > Settings/Groups
Shows: SMTP settings box and the "Groups" grid (columns Name, Recipients, ID) (`NotificationsPanel`).

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| SMTP Settings: Use Default | ui.sysconfig.notifications.SMTPPanel | SetSMTPConfig (empty/default values) | doc | no | admin |
| SMTP Server / SMTP Port / User ID / Password / From* / Timeout (ms) / Use TLS | SMTPPanel | GetSMTPConfig; SetSMTPConfig (`SMTPServer, SMTPPort, SMTPUID, SMTPPWD, SMTPFrom, SMTPTimeout, UseTLS`) | doc | no | admin; From format "First-Name Last-Name:Email-Address" |
| Save (SMTP) | SMTPPanel$SMTPSaver | SetSMTPConfig | doc | no | admin |
| Groups grid (Name editable, Recipients cell opens editor) | NotificationsGrid (extends NetGrid) | read `/CONF/MAIL/NOTIF.CFG` via GetSysConf | map §4.3 | no | daily-ish (alerts) |
| Add | NotificationsPanel$2 | client-side new rule "Name.N", id = max+1 | ui | no | admin |
| Delete | NotificationsPanel$3 | on Save: `/file/delete/CONF/MAIL/<id>.NOT` | map §4.3 | no | admin |
| Save | NotificationsPanel.save -> NetGrid.save | `.NOT` uploads (`?load=n`), then `NOTIF.CFG` processed | map §4.3 | no | admin |
| Reload | NotificationsPanel$5 | re-read NOTIF.CFG | map | no | admin |
| Test | NotificationsPanel$6 | saves if dirty, then SendTestEmail `<id>group</id>` | doc | no | admin |
| Copy | NotificationsPanel$7 | client-side duplicate ("Copy of ...") | ui | no | admin |
| Recipients editor "Add/Edit/Remove Recipients" (grid Recipients; provider combo; Add / Delete / Remove All; address validation) | AddressBookDialog, AddressBook | provider list = plain GET `/WEB/MAILTO.XML` (SMS gateway domains); Add inserts `user@provider` | named | no | admin |
| Reset notifications / pending count | UDProxyDevice.resetAllNotifications / getNumPendingNotifications | ResetNot / GetNumPendNot | named | no | no UI calls them in 5.3.2 |

### Emails/Notifications > Customizations
Shows: grid of custom message templates (Name, Customized Content, ID) (`NotificationsContentPanel`).

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Content grid | NotificationContentGrid | GetSysConf `/CONF/MAIL/NTCLIST.CFG` + flag | map §4.3 | no | admin |
| Add / Delete / Copy | NotificationsContentPanel$1/$2/$5 | client-side until Save | ui | no | admin |
| Save | NotificationsContentPanel.save | changed: `/file/upload/CONF/MAIL/<id>.NTC` (processed); removed: `/file/delete/...NTC` | map §4.3 | no | admin |
| Reload | NotificationsContentPanel$4 | re-read list | map | no | admin |
| "Custom Notification" editor: From (optional), Subject, Body, format Text / HTML / XML (`text/plain`, `text/html`, `text/xml`), Ok / Cancel | NotificationContentDialog | saved into `.NTC` `<val id="from/subject/body/mtype">` | map §4.3 | no | admin |
| Add Variable (category combo + variable combo, inserts token at cursor) | NotificationContentDialog$Actions; device.model.lists.UDContentListVariables | categories: Alert, System, SMTP, Variables (`${var.<type>.<id>}`), OpenADR, Security (Elk), Weather, Irrigation, Utility - Meter / Demand Response / Message / Price; e.g. `${alert.subject}`, `${sys.node.#.name}`, `${sys.sunrise}`, `${smtp.from}` | ui | no | admin; module categories are module-dependent |

### Networking > Network Resources
Shows: grid of resources (Name, URL, ID); clicking the URL cell opens the editor (`ui.modules.net.resource.ResourcePanel`). Unsaved changes prompt on tab switch.

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Grid load | ResourceGrid (NetGrid) | GetSysConf `/CONF/NET/RES.CFG` | map §4.1 | no | power-user |
| Save | ResourcePanel.save -> NetGrid.save | delete removed `.RES`, upload changed `.RES?load=n`, upload `RES.CFG` processed | map §4.1 | no | power-user |
| Add | ResourcePanel$1 | client-side, id = max+1 | ui | no | power-user |
| Delete | ResourcePanel$2 | file delete on Save | map | no | power-user |
| Reload | ResourcePanel$4 | re-read RES.CFG | map | no | power-user |
| Test | ResourcePanel$5 -> "Resource Response" dialog | TestNetResource `<id>,<flag>1` (fires the resource; reply bytes shown) | map §4.1 | no | power-user; side effect |
| Copy | ResourcePanel$6 | GetSysConf `/CONF/NET/<id>.RES`, then client duplicate | map | no | power-user |
| Export | ResourcePanel.exportRules | GetSysConf RES.CFG + each `.RES`, zipped locally | map | no | power-user |
| Import | ResourcePanel.importRules | read zip, renumber ids, then Save sequence | map | no | power-user |
| Restore | ResourcePanel$9 | delete all rows (Save), then import from zip | map | no | power-user; destructive |
| Resource Editor: Protocol (http / https / tcp / udp / multicast), Method (GET, POST, CONNECT, DELETE, HEAD, PUT, TRACE), Host, Port, Path, Encode URL, Use SNI (https), Timeout (ms), Mode (URL-Encoded / Raw Text / Binary / C Escaped) | ResourceEditorDialog "Resource Editor" ("Protocol Information" box) | stored in RES.CFG `<ControlInfo>` | map §4.1 | no | power-user |
| Resource Editor: Headers list (Add / Edit / Delete; "Headers" chooser with header-name combo + Value; Authorization asks "Enter Credentials" and builds Basic auth) | HttpHeadersList, $HeaderChooserDialog | part of `.RES` request text | map §4.1 | no | power-user |
| Resource Editor: Body, Actual (read-only preview of the raw request), Update, Save | ResourceEditorDialog | `.RES` content = exact request bytes | map §4.1 | no | power-user |

### Networking > Wake On LAN
Shows: grid (Name, Machine, ID) (`ui.modules.net.wol.WOLPanel`).

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Grid load | WOLGrid | GetSysConf `/CONF/NET/WOL.CFG` | map §4.2 | no | power-user |
| Save / Add / Delete / Reload | WOLPanel$1-$4 | same NetGrid save sequence with `<id>.WOL` | map §4.2 | no | power-user |
| Test | WOLPanel$5 | TestNetResource `<flag>2` (sends magic packet) | map §4.2 | no | power-user; side effect |
| Editor: IP Address + Subnet (default 255.255.255.0) + Calculate (broadcast), Mac Address (validated AA-BB-..), Password | SubnetEditorDialog | WOL rule `<subnet>`, `<mac>`, `<password>` | map §4.2 | no | power-user |

### Networking > Web Server
Shows: controller user web file tree (System, rooted at `/USER/WEB`), local computer file chooser (Computer), file-system usage line, and Homepage (`ui.modules.net.web.WebModulePanel`).

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| File tree load | WebModulePanel.refresh | GetUserDirectory | map §5.4 | no | power-user |
| File-system usage line | WebModulePanel.refreshFSStats | GetFSStat | map §5.5 | no | power-user |
| Homepage: (current) | WebModulePanel.refreshHomePage | GetSysConf `/CONF/WEB.CFG` | map §5.4 | no | power-user |
| Use Default (homepage) | WebModulePanel$1 | upload `/CONF/WEB.CFG` (processed) with `DEFAULT` | map §5.4 | no | power-user |
| Right-click: Upload selected files (also drag and drop from Computer) | WebDirNode (cmd COPY) -> BackupRestore.doLocalLoad | MakeUserDirectory, `/file/upload/USER/WEB/...?load=n`; overwrite prompt (Skip all etc.) | map §2.3/§5.4 | no | power-user |
| Right-click: New Folder | WebDirNode (MKDIR) | MakeUserDirectory (on rename commit) | map §5.4 | no | power-user |
| Right-click: Rename (also in-place edit) | WebDirNode (RENAME), WebDirTree.treeNodesChanged | MoveUserObject | map §5.4 | no | power-user |
| Right-click: Delete | WebDirNode (RMDIR) -> BackupRestore.removeDirectories | RemoveUserDirectory / RemoveUserFile | map §5.4 | no | power-user |
| Drag within tree (move) | WebDirTree drop -> BackupRestore.doISYMove | MoveUserObject | map §5.4 | no | power-user |
| Right-click: Backup (to a local folder) | WebDirNode (BACKUP) -> BackupRestore.saveToFileSystem | GetUserDirectory + GetUserFile per file | map §2.3 | no | power-user |
| Right-click: Backup & Zip | WebDirNode (ZIP) -> BackupRestore.saveToZip | same, into a zip | map §2.3 | no | power-user |
| Right-click: Set as Homepage | WebDirNode (HOME) | upload `/CONF/WEB.CFG` `<Homepage>` | map §5.4 | no | power-user |
| Right-click: Open ... | WebDirNode (OPEN) | opens `<controller>/<path>` in browser | ui | no | power-user |

### Portals
Shows: portal connection status box (Online/Offline, Registered/Not Registered) titled with the portal name, Refresh, and (if portal security enabled) "Requested Services" and "Active Services" account lists (`PortalConfigPanel`).

| Item (label as shown) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Status: Online/Offline, Registered/Not Registered | PortalStatusPanel | GET `/rest/portal/status` (`eventInfo@isRegistered/isConnected`) | named | no | admin; module: Portal Integration - UDI (installed) |
| Refresh | PortalConfigPanel$1 | re-runs status + lists | named | no | admin |
| Active Services list (name, Registered/Pending, Revoke, More Info) | PortalAccountsPanel, PortalAccountPanel | GET `/rest/portal-server/active` | named | no | admin |
| Requested Services list (name, Pending, Approve, More Info) | PortalAccountsPanel | GET `/rest/portal-server/requests` | named | no | admin |
| Approve | PortalAccountPanel$1 | GET `/rest/portal-server/approve/<id>` (state-changing GET) | named | no | admin |
| Revoke | PortalAccountPanel$1 | GET `/rest/portal-server/revoke/<id>` (state-changing GET) | named | no | admin |
| More Info | PortalAccountPanel | opens account `accountinfo` URL in browser | ui | no | admin |
| NorthWrite Portal box: Enabled, IP, TX Port (UDP), RX Port (UDP), Ack Timeout (Secs), TX Interval (Secs), Max Retries, Max Values/TX, Save | ui.sysconfig.portals.NorthWriteConfigPanel | GetSysConf / upload (processed) `/CONF/NRTWRITE.CFG` (`<NorthWriteConfig enabled><ip/><sendPort/><receivePort/><ackTimeout/><sendInterval/><maxRetries/><maxValues/>`) | named | no | module/hardware-dependent: NorthWrite NOC (not installed) |
| NorthWrite RTU tools: "RTU Power Calculations" (Start/End Date, Device, Download Data, Compute, Download Results, Set Download Directory), "Test Data" (Testcase ID, Upload/Delete Test Data), Local upload/download, Send Events to Portal | ui.rtu.UDRtuUploader | GetUserDirectory/GetUserFile/MakeUserDirectory/RemoveUserDirectory/AddUserFile under `/USER/WEB/RTU`; SOAP `RTUTest` | named | no | module/hardware-dependent: NorthWrite NOC (not installed) |

### Not exposed as Configuration UI in 5.3.2 (noted for completeness)
| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Remote access / DDNS host (labels "Remote Access Host", "Check availability", "Change host" exist in NLS) | UDProxyDevice.add/is/get/removeDDNSHost | AddDDNSHost, IsDDNSHostAvail, GetDDNSHost, RemoveDDNSHost | doc | no | no caller in 5.3.2; legacy |
| Internet Access enable/disable | UDMenuSystem (File menu) | InternetAccess | doc | no | lives in the File menu, not here |
| CA certificate store | device.model.TLSCertificates | `/CONF/CACERTS.CFG`, `/CONF/CACERT.*` | named | no | model only, no UI caller |

## 5. Dialogs launched from menus and device panels (main window)

### 5.1 Event Viewer

Shows: live raw event stream (time, control, action, node, event info). Class: ui.UDEventViewer.

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Level: 0. None / 1. Status/Operational events / 2. More info / 3. Device communications events | ui.UDEventViewer | `GetDebugLevel`, `SetDebugLevel` | doc | no | Level 3 shows raw Insteon traffic |
| Clear / Save Log To ... / Copy to clipboard | ui.UDEventViewer | none | ui | no | |
| Always On Top / Automatically Scroll | ui.UDEventViewer | none | ui | no | |

### 5.2 Links tables (PLM / Device / ISY) and Compare

Shows: link records (index, flags, group, address, data bytes). Class: client.ui.InsteonLincNav, InsteonDevLinkNav, InsteonPLMNav, InsteonISYLinkNav, udi.insteon.InsteonLincRec.

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Choose Device / Read Links / From Link | InsteonDevLinkNav$DevLinkDialog | none | ui | no | |
| Start | InsteonLincNav | `DeviceSpecific` `G_DEV_ALL` / `G_ISY_ALL` / `G_PLM_ALL`; records arrive as control `_2` events (inferred) | named | no | |
| Stop | InsteonLincNav$2 | `DeviceSpecific` `STOP` | named | no | |
| Count | InsteonLincNav | none | ui | no | |
| Compare (device vs ISY: Identical / Missing this record / Extra record / Record mismatch / Ignore) | InsteonDevLinkNav.compareThread | `G_ISY_ALL` | named | no | **Key troubleshooting tool** |
| Save / Load (XML file) / Close | InsteonLincNav | none | ui | no | |

### 5.3 Device options dialogs ("Options" button)

All use SOAP `DeviceSpecific` (`<command>`, `<node>`, `<p1>…`, `<CDATA>`) unless noted. Property ids are the strings sent with `SETPROP`.

| Item (label) | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Device Options for X (generic; Query, Done) | client.ui.InsteonPropertiesDialog | `GETPROPS`, `QRYPROPS`, `SETPROP` | named | no | "Support for these settings may vary" |
| — LED Brightness, LED Backlight, LED On, LED on TX, Blink on Error, No LED | InsteonPropertiesDialog | `SETPROP` `LEDBRT`, `LEDBL`, `LED`, `TXLED`, `ERRBLINK` | named | no | |
| — Program Lock, Key Beep / Beep, Resume Dim, RF Enabled, Powerline, Smart Hops | InsteonPropertiesDialog | `PLOCK`, `BEEP`, `RDIM`, `RF`, `POWERLINE`, `SMARTHOPS` | named | no | |
| — Load Sense (Top/Bottom), Dual Line / Single Line, 3-way line mode, Momentary/Latching | InsteonPropertiesDialog | `LSENSETOP`, `LSENSEBOT`, `SLINE`, `LATCH` | named | no | |
| — Sensors: Repeat Open/Closed/Wet/Dry messages, Ignore Jumper, One Node/Two Nodes, Heartbeat Interval, Low Battery Level, Send Cleanup Messages | InsteonPropertiesDialog | `OPENREP`, `CLOSEREP`, `IGNJUMPER`, `TWOGROUPS`, `HEARTBEATI`, `LOWBATT`, `CLEANUP` | named | no | Hidden door / leak / open-close sensors |
| — Motion Sensor II: Timeout, Darkness Sensitivity, Sensing mode, On commands only, Night only, Motion/Light/Hot/Cold/Tamper/Heartbeat/Low-battery node counts and reporting | InsteonPropertiesDialog | `TIMEOUT`, `DARKSENSE`, `SENSING`, `ONONLY`, `NIGHT`, `N*`/`M*`/`R*` ids | named | no | 2844 PIR |
| — Ballast dimmer: Dual Relay / Dimmer Mode, Group 1-4 Enable, Min/Max Volts, On Level Volts, Ramp Rate | InsteonPropertiesDialog | `DIMMODE`, `G1ENABLE`…`G4RR`, `BALLASTRR`, `BALLASTVOLTS`, `BALLAST_OL_OPTS` | named | no | Rare |
| — RemoteLinc 2 mode: 8-Scene Toggle / non-Toggle, 4-Scene, 2-Scene, 1-Scene | InsteonPropertiesDialog | `SETPROP` `MODE` | named | no | Mini remote |
| — Thermostat: Report Humidity | InsteonPropertiesDialog / client.ui.ThermostatOptionsDialog | `REPHUM` / `DB` raw command | named | no | |
| IOLinc options: Momentary hold time, Latching / Momentary A/B/C, Relay Follows Input, Trigger Reverse, Send X10, LED on TX, Program lockout, Beep | client.ui.IOLincOptionsDialog (new) / IOLincDurationDialog (old fw) | `GETPROPS`/`SETPROP` `MHOLD`, `MTYPE`, `RELAY`, `REVERSE`, `X10`, `LED`, `PLOCK`, `BEEP`; old: `DB` raw | named | no | Garage doors |
| Motion Sensor (2842) options: Timeout, LED Brightness, Darkness Sensitivity, Sensing / On-only / Night mode | client.ui.MotionSensorOptionsDialog | `DeviceSpecific` `DB` (IDB op 1/2 read/write device memory) | named | no | Battery device must be awake |
| SwitchLinc Timer options: Default Timeout, Countdown Timer Enabled, Trigger Group, LED On, 1 Minute Warning, LED on TX, lockout | client.ui.SWLTimerDialog | `DB` raw commands | named | no | Rare |
| Micro On/Off timer | client.ui.MicroOnOffTimerDialog | `DB` extended command | named | no | Rare |
| SynchroLinc: Trigger Threshold (W), Holdoff (s), Hysteresis (W) | client.ui.SynchroLincOptionsDialog | `DB` extended command | named | no | Rare |
| EZRain/EZFlora zone timers (Zone 8 Pump/Normal) | client.ui.EZRainTimerDialog | `G_TV`/`S_TV` | named | no | Rare |
| FanLinc panel (fan Off/Low/Med/High) | client.ui.FanLincLocationPanel, InsteonFanLevel | `UDIService` DON with level | doc | partial | App can dim; fan level labels missing (inferred) |

## 6. Modules and hardware-dependent features

Classes are relative to `com.universaldevices`. Proto: `doc` = action in `udiws30.ws`, in a module WSDL the controller publishes (`/WEB/udizw1.ws` Z-Wave, `/WEB/udielk1.ws` ELK, `/WEB/udisep1.ws` SEP), or a UDI-published REST path; `map` = in `console-protocol.md`; `named` = call or URL name found in bytecode, payload not mapped; `ui` = client-only; `unk` = not identified.

**Transport notes**
* Module SOAP actions do **not** go to `/services`. The console looks up the service by `serviceType` in `/desc` and posts to its `controlURL`: Z-Wave `UDIZWaveWebServices` → `POST /zwaveServices`, ELK `UDIELKWebServices` → `POST /security/elk`, SEP `UDISEPWebServices` → `POST /sepServices` [live `/desc`]. Same envelope and auth as §0.1 (`upnp.UDIWebServiceProcessor` → `UDProxyDevice.submitSOAPRequest(service, action, …)`).
* "Config file" items read with `GetSysConf <path>` and save with `POST /file/upload<path>` (with processing) via `UDProxyDevice.getSystemConfigurationFile` / `saveSystemConfigurationFile`. The mechanism is mapped (§5); the file formats are not, so they are tagged `map (file fmt unmapped)`.
* Generic U7 node panels and node-server devices send commands as `GET /rest/nodes/<addr>/cmd/<cmd>[/<val>[/<uom>]][?<p>.<uom>=<v>…]` (`ui.u7.locationView.U7LocationViewGeneric.runWidgetCommand`).
* Driver "Options" dialogs use SOAP `DeviceSpecific` (on `/services`; not in `udiws30.ws`) with sub-commands `GETPROPS`, `QRYPROPS`, `SETPROP`, `SCHED` (`UDProxyDevice.sendDeviceSpecific`).

Installed on this unit (`/rest/config` `<features>`): OpenADR (21010), Networking (21040), AMI Electricity Meter (21050), Portal UDI (21075); hardware "ISY 994i 1024 IR". Live read-only checks: `/rest/emeter/module` returns an IPD R301 Zigbee module with EUID; `/rest/zb` shows the Zigbee SEP network `status="Down"`; `/rest/oadr` returns 400 (not configured or not 2.0, inferred); `/rest/billing/today` returns base-price tiers; `/rest/profiles/ns/0/connection` returns `<connections max="25">` with none configured.

Where the module UIs live:
* Main window top-level tab **"Elk"** (if ELK enabled), plus an ELK status strip in the main window (`GUISystem.addSecuritySystemPanel`, `ui.elk.UDElkSlimPanel`).
* Menu bar **"Z-Wave"** (if Z-Wave module) and **"Node Servers"** (if `isUXTSupported`).
* Configuration tab sub-tabs (`ui.views.SystemConfigurationView`): `System`, `Emails/Notifications`, `IR` (IR hardware), `Elk` (ELK), `Electricity` (electricity or SEP support), `Climate` (weather), `Networking` (net module; see §4), `Gas` (gas meter), `Portals` (portal modules, incl. NorthWrite/RTU; see §4). The `System` sub-tab also embeds the Zigbee coordinator panel (if coordinator) and a legacy ELK panel (ELK supported, module not enabled).
* Right-click menu on a device: "Z-Wave" submenu (Z-Wave nodes). The device panel shows Options/Users/Schedule/Anti-Theft buttons on generic U7 nodes.

---

### Z-Wave — menu bar "Z-Wave" (module/hardware-dependent: Z-Wave 21100 not installed)
Shows: the dongle and network operations. `ui.driver.zwave.ZWaveProductDriver.refreshDeviceMenuItems` / `onDeviceMenuAction`. Item visibility depends on dongle role (SUC/SIS/primary, 300 vs 500 series).

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| "Z-Wave dongle not responding" (disabled placeholder) | driver.zwave.ZWaveProductDriver | n/a | ui | no | Shown when the dongle is missing |
| Add a Z-Wave Device | ZWaveProductDriver$AddDeviceDialog | `IncludeDevice`; dialog Stop → `StopIncludeExclude` | doc | no | Include, with progress dialog (`ZWaveLinkProgressDialog`) |
| Remove a Z-Wave Device | ZWaveProductDriver$ExcludeDeviceDialog | `ExcludeDevice`, `StopIncludeExclude` | doc | no | Exclude |
| Shift Primary to another Controller | ZWaveProductDriver | `ReplicateSendPrimary` | doc | no |  |
| Learn Mode (Classic / NWI / NWE / Exclude-only variants) | ZWaveProductDriver$FinishLearnDialog | `StartLearnMode`, `StartLearnModeNWI`, `StartLearnModeNWE`, `StartLearnModeExclude` | doc / named | no | Only `StartLearnMode` is in udizw1 |
| Synchronize Nodes > New & Deleted | ZWaveProductDriver | `Sync` | doc | no |  |
| Synchronize Nodes > All | ZWaveProductDriver | `SyncFull` | doc | no | Confirm dialog |
| Heal Z-Wave Network | ZWaveProductDriver | `HealNetwork` | named | no | Command handled; menu visibility conditional (inferred) |
| Repair Links (network) | ZWaveProductDriver | `RepairLinks` | named | no | Removes links to missing devices |
| Options > Allow secure devices to be added: Yes / No / Help | ZWaveProductDriver | `UnprotectNetworkKey` / `ProtectNetworkKey` | named | no | S0 key exposure |
| Options > Use Network Wide Search (NWI/NWE): Yes / No | ZWaveProductDriver | `SetNWIOn` / `SetNWIOff` | named | no |  |
| Options > Automatically put battery devices back to sleep: Yes / No | ZWaveProductDriver | `SetAutoSleepOn` / `SetAutoSleepOff` | named | no |  |
| Options > Freeze ISY Nodes: Yes / No / Help | ZWaveProductDriver | `SetNodeFreezeOn` / `SetNodeFreezeOff` | named | no |  |
| Advanced > Stop Adding or Removing a Z-Wave Device | ZWaveProductDriver | `StopIncludeExclude` | doc | no |  |
| Advanced > Factory Reset Z-Wave dongle | ZWaveProductDriver | `FactoryResetDongle` | doc | no | Destructive, double confirm |
| Advanced > Select Z-Wave Antenna > Internal / External | ZWaveProductDriver | `SetActiveAntenna <type>0|1</type>` | doc | no |  |
| Advanced > Upgrade Z-Wave Firmware | ZWaveProductDriver | `UpgradeZWaveFirmware` | named | no |  |
| Advanced > Upload Z-Wave Firmware Image | driver.zwave.ZWaveFirmwareUploader | SOAP `AddUserFile` to `/CODE/<file>` (`UDProxyDevice.addUserFile`) | named | no | Admin-only (`isAdminExt`) |
| Advanced > Z-Wave Information | ZWaveProductDriver.showZWaveInfo | dongle values from events/`GetNodeDef` (inferred) | named | no | Read-only info popup |
| Advanced > Test all General Error/Status messages | driver.zwave.ZWaveGeneralStatusDialog | none (local test of message texts) | ui | no | Developer item |
| Backup > Normal / Full / Backup (500 series) | ZWaveProductDriver | `BackupDongle` (`<full>true</full>` for Full) | named | no | Backup stored on the ISY |
| Restore | ZWaveProductDriver | `RestoreDongle` | named | no | Factory-resets the dongle, then restores |
| Z-Wave Version | ZWaveProductDriver$4 | `GetVersion` | named | no |  |

### Z-Wave — device right-click "Z-Wave" submenu (module/hardware-dependent: Z-Wave not installed)
Shows: per-node maintenance. `ZWaveProductDriver.addNodeMenuItems` / `onNodeMenuAction` / `addZWaveNodeOptions`.

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Synchronize (this device) | ZWaveProductDriver | `SyncFull <id>` | doc | no | Reloads node defs (`GetNodeDef`) |
| Remove Failed Node | ZWaveProductDriver | `RemoveFailedNode` | named | no |  |
| Replace Failed Node | ZWaveProductDriver$ReplaceDeviceDialog | `ReplaceFailedNode` | named | no |  |
| Update Neighbors | ZWaveProductDriver | `UpdateNeighbors` | named | no |  |
| Repair Links (node) | ZWaveProductDriver | `RepairLinks <id>` | named | no |  |
| Set Configuration Parameter | driver.zwave.ZWaveQuickConfigDialog ("Z-Wave Configuration Parameters": Parameter Number/Size/Value, hex, +/-; QUERY / SET / CLOSE) | `QueryConfigParam`, `SetConfigParam` | named | no | Common need for Z-Wave users |
| Show Information in Event Viewer > All / Node Details / Link Details / Network Details | ZWaveProductDriver | `ShowNodeAll` / `ShowNode` / `ShowNodeLinks` / `ShowNodeNetwork` | named | no | Output arrives as events in the Event Viewer |
| Z-Wave Options > Always Awake: Yes / No | ZWaveProductDriver | `SetCommonNodeProperty ALWAYSAWAKE` | named | no | Submenu loads lazily via `GetCommonNodeProperty` |
| Z-Wave Options > Automatically sends status updates: Yes / No / Default × (Just this node / all nodes for this channel / all nodes for this device), Help | ZWaveProductDriver | `SetCommonNodeProperty AUTONOTIFY` (0–2, 100–102, 200–202) | named | no |  |
| Z-Wave Options > User Code Report Style: Default / Alarm Level / Notify Value / Notify Report, Help | ZWaveProductDriver | `SetCommonNodeProperty UCS` | named | no | Door locks |
| Z-Wave Options > Custom Sensor/Button Press detection > Update Device Status: Yes / No / Default, Help | ZWaveProductDriver | `SetCommonNodeProperty CBPSTATUS` | named | no |  |
| Add/Refresh Button Press Node | ZWaveProductDriver | `AddNodeButtonPress` | named | no |  |
| Add/Refresh Basic Node | ZWaveProductDriver | `AddNodeBasic` | named | no |  |

### Z-Wave — device panel buttons and dialogs (module/hardware-dependent: Z-Wave not installed)
Shows: the generic U7 node panel (`ui.u7.locationView.U7LocationViewGeneric`) with Z-Wave extras (`driver.zwave.U7CustomZWave`).

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Node command widgets (On/Off/levels/setpoints…) | u7.locationView.U7LocationViewGeneric | `GET /rest/nodes/<addr>/cmd/…` | doc | no | Same pattern as other node families |
| Options (device properties: Report Luminance/Humidity/Temperature/Battery, Enable PIR, Wakeup when Battery Inserted, Water Alarm Mode, Invert Relay Polarity…) | driver.zwave.ZWavePropertiesDialogManager → driver.UDProductDriverPropertiesDialog ("Device Options for …", Query / Done) | `GetNodeProperty` / `SetNodeProperty` (zwave service) and `DeviceSpecific GETPROPS/QRYPROPS/SETPROP` | named | no | Per-device-type option sets |
| Users (door locks: SET / DELETE / ENABLE / DISABLE / EDIT / DONE, access code, schedule) | driver.zwave.ZWaveDoorLockUsersPopup ("Door Lock User Settings") | `UserQuery`, `UserSetCode`, `UserDelete`, `UserSetRole`, `UserEnableSchedule`, `UserDisableSchedule` | named | no | Kwikset/Yale/Schlage variants |
| User schedule (QUERY / APPLY / CANCEL; weekday or date From/To; Yale "For") | ZWaveDoorLockUserSchedulePopup{Generic,Kwikset,Yale,Schlage} ("Door Lock Settings") | `UserSetSchedule`, `UserDeleteSchedule` | named | no |  |
| Anti-Theft Unlock (State, Mode, Manufacturer, Alliance Entity ID, hints, Access Code; UNLOCK / QUERY / CLOSE) | driver.zwave.ZWaveQuickAntiTheftUnlockDialog | `AntiTheftUnlockQuery`, `AntiTheftUnlockUnlock` | named | no |  |
| Configuration parameter table (Param / Size / Value; right-click Query) | driver.zwave.innerZWaveConfigTableModel | `QueryConfigParam`, `SetConfigParam` | named | no |  |

### ELK — main window tab "Elk" and status strip (module/hardware-dependent: Elk 21090 not installed)
Shows: live tables of the M1 panel (`ui.elk.UDElkMainPanel`): tabs Areas ("All Areas", "Area n"), Zones, Keypads, Outputs, Thermostats. All calls are on `POST /security/elk`.

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Status load / topology | device.model.elk.UDElkWebServiceProcessor | `GetTopology`, `GetAllStatus`, `Get{Area,Zone,Keypad,Output,Thermostat}Status` | doc | no | Events update the tables |
| Areas table (Area, Name, Armed Status, Arm Up State, Alarm State, Bypassed); right-click Refresh / Bypass Violated Burglar zones / Unbypass Burglar zones / Query Area / Query All Areas | elk.tables.UDElkAreaTableModel | `BypassArea`, `UnbypassArea`, `QueryAreaArmStatus`, `QueryAll` | doc | no |  |
| Zones table (Area, Zone, Name, Type, Status, Physical Status, Volts, Temp); right-click Refresh / Toggle Bypass/Unbypass / Query Voltage / Query Temperature / Query All Zones / Trigger Zone Open | elk.tables.UDElkZoneTableModel | `BypassZoneToggle`, `QueryZoneVoltage`, `QueryZoneTemperature`, `QueryZoneStatus`, `TriggerZone` | doc | no |  |
| Keypads table (Area, ID, Name, F1–F6, Temp, Last Reported Key Press); right-click Refresh / Query Temperature / Press > Press F1…F6 | elk.tables.UDElkKeypadTableModel | `QueryKeypadTemperature`, `KeypadPressFuncKey` | doc | no |  |
| Outputs table (ID, Name, Status); right-click Refresh / Query All Outputs / Off / On / On with 5 sec Off Timer / On with 30 sec Off Timer | elk.tables.UDElkOutputTableModel | `SetOutputOff`, `SetOutputOn` (timer as parameter, inferred), `QueryOutputs` | doc | no |  |
| Thermostats table (ID, Name, Mode, Fan, Temp, Heat SP, Cool SP, Humidity, Hold; editable cells); right-click Refresh / Query / Mode (Auto/Off/Heat/Cool/Emergency Heat) / Fan / Hold | elk.tables.UDElkThermostatTableModel | `ThermostatCmd`, `QueryThermostat` | doc | no |  |
| Status strip: area selector, armed/arm-up/alarm state, Arm Stay / Arm Away / Disarm / Go to ELK Console | elk.UDElkSlimPanel | `ArmArea` (mode as parameter); console URL from `GetSecuritySysURLs` | doc / named | no | Opens ELK RM in the browser |

### ELK — Configuration > "Elk" sub-tab (module/hardware-dependent: Elk not installed)

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Configuration: Enabled, IP Address, Port, TLS, TLS Username, TLS Password, Access Code, Disable All On/Off; Save, Refresh Topology | elk.UDElkConfigPanel (border "ELK M1XEP") | read `GetSecuritySysConfig ELK`, save `ConfigureSecuritySys ELK <ELK-Config>…`; `RefreshTopology` | named / doc | no | XML tags `Enabled, IP, Port, SCode, DisableML, SSL, Username, Password` |
| Export: Available / Export List, << Add To Export List, Remove From Export List >>, Refresh, Save, Export (save "ELK export file" .xml) | elk.UDElkExportPanel | `GetNodesConfig` (doc), list kept in `/CONF/ELKXPRT.XML` (`UDManagedContentList`) | doc / map (file fmt unmapped) | no | Exports ISY nodes for ElkRP |

### ELK — legacy panel without the module (module/hardware-dependent)
Shows: `ui.securitysystem.ELKConfigPanel` in Configuration > System (ELK supported, module not enabled) and `ui.securitysystem.ELKPanel`.

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Disable All On/Off, SSL, IP Address, Port, Access Code, TLS user/pass; Save, Refresh Topology, Generate ELK Export File | securitysystem.ELKConfigPanel | `GetSecuritySysConfig`, `ConfigureSecuritySys`, `GetNodesConfig` | named | no | Note "*The Elk Module is required for full Elk Functionality" |
| Arm Stay / Arm Away / Disarm (Access Code), Go to ELK Console | securitysystem.ELKPanel | `SecuritySystemRequest` (codes a7/a8/a0, inferred arm-stay/away/disarm), `GetSecuritySysURLs` | named | no | WSDL has a different action, `SecuritySystemAction` |

### IR — Configuration > "IR" sub-tab (installed: ISY 994i IR hardware)
Shows: the table of learned IR codes (`ui.ir.IRConfigPanel`, `IRSummaryTableModel`: Name, IR Code, Status = Press / Double Press / Hold / Release). Codes are also used as program conditions (`<ir>` in §1.3).

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Load table | ir.IRConfigPanel.loadConfig | `GetSysConf /CONF/IR.CFG` | map (file fmt unmapped) | no | Parser `ir.IRCodeParser` (tags PRE, PRE2, HLD, REL) |
| Enter Learning Mode / Leave Learning Mode (toggle) | ir.IRConfigPanel.learnIrButtonPressed | SOAP `SetIrMode <flag>1|2</flag>` on `/services` | named | no | Learned codes arrive as events and fill the table (inferred) |
| Edit name / save | ir.IRConfigPanel.saveConfig | `POST /file/upload/CONF/IR.CFG` | map (file fmt unmapped) | no | Also refreshes the client IR map used by the program editor |
| Import Default IR Codes | ir.IRConfigPanel.importDefaultIRConfig | client downloads `https://www.universal-devices.com/ir/99/IR.CFG`, then uploads `/CONF/IR.CFG`; the controller reboots | map | no | Overwrites codes. External URL may be dead |
| Default button names (TV, VCR, Sat, 0–9, Volume ±, Channel ±…) | ir.IRButtonNames | none | ui | no | Name suggestions |

### Electricity — Configuration > "Electricity" sub-tab (installed: OpenADR 21010 + AMI Electricity Meter 21050)
Shows: tabs added by capability (`ui.modules.electricity.ElectricityModulePanel`): "Main" (basic utility pricing), "Open AutoDR" (OpenADR), "AMI Meter" (SEP device), "Modules" (FYP / meter). A stub label "Please use the Dashboard for Electricity Configuration" appears when no tab applies.

#### Main (power management)

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Common Settings: Base Price (cent), Enrollment Group, Provider; Save | modules.electricity.PowerManagementPanel | `GetSysConf` / upload `/CONF/ELEC.CFG` | map (file fmt unmapped) | no | Applies if `hasBasicUtilityPricingSupport` (inferred present; `/rest/billing/today` shows a base price) |
| Power Management Settings grid (Name, Device Class, Wattage, DC period) per device | PowerManagementGrid / PowerManagementGridModel | `SetNodePowerInfo` per changed node | doc | no | Device classes from `UDNLS` (`DC_*`: HVAC, Water Heater, Pool Pump, EV…) |
| Status box (Flex Your Power active, Base/Current Price, voltage, channels) | ElectricityDataUI | events (`addEMonitorListener`) | named | no | Read-only |

#### Open AutoDR (installed)

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| OpenADR Settings: Enabled, OpenADR Profile (1.0/2.0), Server URL, Confirmation URL, Polling Interval, User ID, Password | modules.electricity.oadr.OpenADRPanel | `GetSysConf` / upload `/CONF/ADR.CFG` (AutoDRConfig; also `ADROPT.CFG`, `ADRR.CFG`) | map (file fmt unmapped) | no | Installed |
| Normal / Moderate / High / Special Mode Settings: Setpoint Offset °, Duty Cycle %, Load Adj % | OpenADRPanel | same file | map (file fmt unmapped) | no |  |
| Revert to original settings when completed | OpenADRPanel | same file | map (file fmt unmapped) | no |  |
| OpenADR 2.0 Settings: VTN Interaction Mode (Push/Pull), Evaluation Interval, VTN ID, VEN ID, Party ID, Resource ID, Group ID, Market Context | OpenADRPanel.getAutoDR2Panel | same file | map (file fmt unmapped) | no |  |
| Ramp Up Settings: "Upto (H:M)" for Very Near / Near / Far | OpenADRPanel.getRampUpPanel | same file | map (file fmt unmapped) | no |  |
| OpenADR Status: Status, Mode, Price, Start Time, End Time | OpenADRPanel.onOpenADRStatus | events | named | no | Live status |
| Save | OpenADRPanel$AutoDRSaver | upload `/CONF/ADR.CFG` | map | no |  |
| Show Events → "OpenADR 2.0 Events" dialog: Events Summary grid, Root Information, Active Period, Targets, Signal, Current Value, Intervals; Refresh | oadr.EventDetailsDialog | `GET /rest/oadr` (live returns 400 here) | named | no |  |
| Opt Out / Opt In (selected event) | EventDetailsDialog.processOpt | `/rest/oadr/<eventId>/optout` or `/optin` | named | no |  |
| Clear Events | EventDetailsDialog | `/rest/oadr/clear` | named | no |  |
| Cancel opt schedule | device.model.elec.oadr.AutoDRConfig | `/rest/oadr/opts/cancel` | named | no | URL builder only; no UI caller found |

#### AMI Meter (installed: AMI Electricity Meter; Zigbee SEP)

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| AMI Meter Settings: Enabled, Euid, Polling Interval, Install Code, PAN ID, Extended PAN ID, Channels (SEP Only / All / Clear), Network Status, Time Status; Save | modules.electricity.ZigbeeDeviceConfigPanel, ZigbeeChannels | `GetSysConf` / upload `/CONF/EMETER.CFG`; `GET /rest/emeter/module` (euid, firmware) | map / doc | no | Installed. Live module IPD R301, network Down |
| Get Install Code (choose 24 or 32 bytes) | ZigbeeDeviceConfigPanel$3 | none (generated locally, `InstallCodeGen`) | ui | no | Give the code to the utility for joining |
| Meter Options: On demand on or above n KW → Change setpoints by n°, Activate scene, Notify me; Save | ZigbeeMeterOptions / ZigbeeOptions | upload `/CONF/EMMO.CFG` (inferred mapping) | map (file fmt unmapped) | no |  |
| Price Options: On price on or above $ → setpoints / scene / notify | ZigbeePriceOptions | `/CONF/EMPO.CFG` (inferred) | map (file fmt unmapped) | no |  |
| Load Control (DRLC) Options: On criticality on or above (Green, 1–5, Emergency, Planned Outage, Service Disconnect), Opt-In, load-adjust scene, Revert to original settings | ZigbeeDRLCOptions | `/CONF/EMDO.CFG` (inferred) | map (file fmt unmapped) | no |  |
| Message Options: On criticality on or above (Low…Critical), Confirm | ZigbeeMessageOptions | `/CONF/EMMSO.CFG` (inferred) | map (file fmt unmapped) | no |  |
| Utility message popup ("Message from …", Priority, Start Time, Duration; Confirm) | ui.SystemEventsHandler.onMessageStart / onMessageStop | `SEPConfirmMessage` on `/sepServices` | doc | no | Event-driven popup |
| DR event opt in/out | device.model.elec.SEPServiceProcessor | `SEPDROpt` | doc | no | No UI caller found in 5.3.2 |
| Price / DRLC / message lists | device.model.elec.SEPRESTProcessor | `GET /rest/emeter/price`, `/rest/emeter/drlc`, `/rest/emeter/message` | doc | no | Feed the status views |

#### Modules (module/hardware-dependent: Electricity Monitor 21011, Current Cost 21014 not installed)

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Flex Alert Settings: Enabled, Server URL, Polling Interval; Save, Reset | modules.electricity.ElectricityConfigPanel | `/CONF/FYP.CFG` | map (file fmt unmapped) | no | California Flex Your Power. Legacy |
| Electricity Meter Settings: Enabled, Brultech ECM1240 / Zigbee Brultech ECM1240 / Current Cost Envi, URL, interval; Save | ElectricityConfigPanel | `/CONF/ELECMTR.CFG`; client opens a **direct TCP socket** to the ECM-1240 to toggle real-time mode (`ui.modules.brultech.Brultech`) | map / ui | no | Hardware-dependent |

#### Billing (no UI)

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Billing today/yesterday/cycle (+ reset), hourly reports | device.model.elec.BillingInfo, BillingReports | `/rest/billing/{today,yesterday,cycle}[/reset]`, `/rest/billing/report[/today|/yesterday]` | named | no | URL constants only; no console UI calls them. Live `/rest/billing/today` works |

### Zigbee coordinator — Configuration > System (module/hardware-dependent: RCS Zigbee 22000 not installed; shown only if `isZigbeeCoordinator`)

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Zigbee Settings: Enabled, Power, Pan ID, Link Key, Network Key, Channels (All / Clear / Compatibility), Status; Save | sysconfig.zigbee.ZigbeeConfigPanel | `/CONF/ZIGBEECO.CFG` | map (file fmt unmapped) | no |  |
| Configure Routers | sysconfig.zigbee.ZigbeeRouterConfig | local USB/serial (`common.comm.telegesis`) | ui | no | Configures a router stick plugged into the PC |
| Diagnostics → "Zigbee Diagnostics": node grid; Refresh / Find Range Extenders / Ping Node / Remove Node / Refresh Signal Levels / Done | sysconfig.zigbee.ZigbeeDiagnosticsDialog | `GET /rest/zb/nodes`, `/rest/zb/scanNetwork`, `/rest/zb/nodes/<euid>/ping`, `/rest/zb/ntable`, `/rest/zb/nodes/<euid>/remove`; status `/rest/zb` | named | no | `/rest/zb` answers live (SEP network) |

### Climate / Weather / Irrigation — Configuration > "Climate" (module/hardware-dependent: Weather 21020, Irrigation/ETo 23000 not installed)

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Weather Provider Settings: Enabled, Location ID (Station/Area), Unit (Metric/US), polling; Find ("Choose Area"), Locate Me, "Choose Station"; Save | modules.climate.ClimateConfigPanel | `/CONF/CLIMATE.CFG`; the client calls the HAMWeather/Aeris API directly to look up locations and validate | map / ui | no | External API, likely defunct |
| Irrigation Settings: Calculation Method, Irrigation Region, Absorption Factor, Crop Coefficient/Plant Type, Water Applied per Irrigation Cycle; Calculate (Water Available/Soil Type, Managed Allowable Depletion %) | ClimateConfigPanel, IrrigationCalculator | same file | map (file fmt unmapped) | no | ETo irrigation |
| Status (observations) | ClimateObservationsUI | events | named | no |  |

### Gas — Configuration > "Gas" (module/hardware-dependent: Gas Meter 21012 not available)

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Gas Meter Settings: Enabled, Meter Type, Polling Interval; Save | modules.gas.GasConfigPanel | `/CONF/GASMTR.CFG` | map (file fmt unmapped) | no |  |
| Gas meter status (Total, Last Read Time) | modules.gas.GasMeterUI | events | named | no |  |

### Energy-monitor and other device drivers (module/hardware-dependent)
Shows: product drivers registered in `ui.driver.UDProductDrivers` (Z-Wave, RCS, GNC, EM3, Brultech, NCD, Lutron). Their nodes appear in the device tree; the extras below come from the device panel "Options"/"Schedule" buttons.

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| EM3 Options (Debug, Realtime, KYZ mode, Temp unit; report and send intervals for power, VA, temperature, pulse; pulse count factor; Save, Reset kWh, Reset Pulse, Reboot) | driver.udi.em3.EM3OptionDialog | `GET /rest/nodes/<addr>/cmd/…` (`EMonitorCommands`) | doc | no | EM3 25100 not installed |
| Brultech GEM/ECM Options (CT1/CT2 type and range, PT settings, publish interval, trigger, Start/Stop real-time, Reset counters; Save) | driver.brultech.BrultechOptionDialog | `GET /rest/nodes/<addr>/cmd/…` | doc | no | Electricity Monitor 21011 not installed |
| RCS thermostat Schedule ("Schedule for …"; Query / Done / Cancel) | driver.rcs.RCSThermostatScheduleDialog | `DeviceSpecific SCHED` / `SETPROP` | named | no | RCS Zigbee not installed |
| RCS link thermostat / load controller, stop | driver.rcs.RCSProductDriver | `DiscoverNodes` (family RCS Zigbee, type TSTAT / LC), `CancelNodesDiscovery` | named | no |  |
| NCD, GNC, Lutron, IPD device support | driver.ncd/gnc/lutron/ipd | generic U7 panel + `/rest/nodes` commands | doc | no | NCD 25000 / Lutron not installed |
| Generic "Options" dialog (Query / Done) | driver.UDProductDriverPropertiesDialog | `DeviceSpecific GETPROPS / QRYPROPS / SETPROP` | named | no | Shared by all driver families |
| Generic node panel command buttons | u7.locationView.U7LocationViewGeneric | `GET /rest/nodes/<addr>/cmd/<cmd>/…` | doc | no | Also the base panel for node-server nodes |

### Node Servers — menu bar "Node Servers" (available: firmware supports it, 25 slots, none configured live)
Shows: `ui.uxt.UXTNodeServerMenu`, `uxt.UXTRestProcessor`.

| Item | Class | Controller call(s) | Proto | App | Notes |
|---|---|---|---|---|---|
| Configure > Query | ui.uxt.UXTNodeServerMenu | `GET /rest/profiles/ns/0/connection` | doc (inferred: UDI node-server API) | no | Lists the slots |
| Configure > [nn] slot → Network Connection / edit existing | ui.uxt.UXTNodeServerConfigDialog ("Node Server Configuration": Profile Name, host, Port, Timeout, Enabled, SSL, SNI, base URL, user/password (inferred); Ok / Cancel / Delete / Upload Profile) | set `/rest/profiles/ns/<n>/connection/set/network?…`; delete `/rest/profiles/ns/<n>/connection/remove` | doc (inferred) | no |  |
| Upload Profile (zip or folder) | UXTNodeServerConfigDialog, uxt.UXTProfileUploader | `/rest/profiles/ns/<n>/files/remove`, then upload each file to `/rest/ns/<n>/profile/upload/<type>/<file>` | doc (inferred) | no |  |
| <server> > Add Node > <node type> | ui.uxt.UXTNodeServerAddNodeDialog ("Add Node": Name, Node Address, Primary Node Address; Ok / Cancel) | `/rest/ns/<n>/nodes/<addr>/add/<nodedef>?primary=…&name=…` | doc (inferred) | no |  |
| <server> > Add All Nodes | UXTNodeServerMenu | `/rest/ns/<n>/add/nodes` | doc (inferred) | no |  |
| Profile download (to render node defs) | uxt.UXTRestProcessor | `/rest/profiles/family/10/files`, `/rest/profiles/family/10/profile/<n>/download/<type>/<file>` | doc (inferred) | no | Background |
