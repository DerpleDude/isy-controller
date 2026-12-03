# ISY994 Admin Console: undocumented wire protocol

Reverse-engineered interoperability notes for the Universal Devices Java Admin Console
(`insteon.jar`, firmware/console 5.3.2, platform `ISY-C-994`). They cover the features the
published SOAP contract (`udiws30.ws`, `udiobjs.xsd`, `udievnts.xsd`) and the REST API leave out,
so that a C# backend can reimplement them.

**How this was produced.** The class files were analysed statically with a home-grown constant-pool
and bytecode lister (string literals, method and field refs, and their order within each method).
No decompiler was used and no console code was executed. Read-only calls against the owner's
controller were used to check formats.

**Evidence tags used throughout**

| Tag | Meaning |
|---|---|
| **[live]** | Seen in a real response from the controller (read-only GET or `Get*` SOAP call). |
| **[bytecode]** | Read directly from the console's bytecode: literals, call order and branch logic. |
| **[inferred]** | Reasoned from names, context or partial evidence. Not proven. |

Classes are named relative to `com.universaldevices` unless a full name is given.

---

## 0. Common transport (applies to every section)

### 0.1 SOAP calls  [bytecode, live]

* `POST /services` (the `controlURL` from `/desc`). HTTP/1.1, Basic auth (`Authorization: Basic …`).
* Headers the console sends (`soap.AbstractHTTPRequest.getHeader`, `soap.UDSOAPRequest.getHeader`):
  ```
  POST /services HTTP/1.1
  Host: <host[:port]>
  Connection: close
  Authorization: Basic <b64>
  Content-Length: <n>
  Content-Type: text/xml; charset="utf-8"
  SOAPACTION:"urn:udi-com:service:X_Insteon_Lighting_Service:1#<Action>"
  ```
  The console ends header lines with a bare `\n`. The controller accepts that, and it also accepts
  normal CRLF [live].
* Body (`UDSOAPRequest.getSOAPEnvelope`). It has no XML declaration and no namespace on `s:`:
  ```xml
  <s:Envelope><s:Body><u:ACTION xmlns:u="urn:udi-com:service:X_Insteon_Lighting_Service:1">…params…</u:ACTION></s:Body></s:Envelope>
  ```
  When UPnP security is on, the envelope is signed or encrypted (`DecryptAndExecute`). That case is
  out of scope here.
* Success means **HTTP 200** (`UDHTTPResponse.setStatus`: `opStat = status == 200`).
* The undocumented `Get*` actions below return their payload **as the raw HTTP body, not wrapped in
  a SOAP envelope** [live]. For example, `GetSysConf` returns `Content-Type: application/octet-stream`
  with the file bytes, and `GetAllD2D` returns `text/xml`. A missing file returns
  **HTTP 404** with a small HTML body (`<HTML>…<BODY>/CONF/X not found</BODY></HTML>`) [live].
* A "long timeout" variant raises the socket timeout to 300 s (`ClearConfiguration`, D2D delete,
  `GetAllD2D`).

### 0.2 Raw file transfer endpoints  [bytecode]

`upnp.UDProxyDevice.uploadFile(String path, byte[] data, char op, …)` is the single helper behind
every file write:

| `op` | URL built | Use |
|---|---|---|
| `0` | `POST /file/upload<path>?load=n` | Store the file only. The controller does **not** (re)process it. |
| `1` | `POST /file/upload<path>` | Store, then have the controller **load/process** the file. |
| `2` | `POST /file/delete<path>` | Delete the file. No body. |
| `3` | `POST /file/mkdir<path>` | Create a directory. No body. |

* `<path>` is an absolute controller path such as `/CONF/NET/RES.CFG`. A `/` is inserted if the path
  lacks one. The console does no URL-encoding here.
* Request: `POST`, same Basic auth, `Connection: close`. When there is a body:
  `Content-Length: <n>` and **always** `Content-Type: text/xml; charset="utf-8"`, even for binary
  files such as firmware images. With no body (delete, mkdir) neither header is sent.
* Body: the raw file bytes.
* Response: success means HTTP 200. The console ignores the response body [bytecode]. What the body
  contains is not known.
* `/file/rmdir` exists only as a constant (`common.Constants.REMOVE_DIR_URL`). **No code in 5.3.2 calls
  it.** User directories are removed with the SOAP action `RemoveUserDirectory` instead (§5.4).
* If the console reaches the controller through a portal (`_url_base` has a path prefix, for example
  `/isy/…`), the prefix is added in front of these paths.

### 0.3 Undocumented SOAP actions found (summary)

| Action | Params | Purpose | § |
|---|---|---|---|
| `GetAllD2D` | none | All program definitions plus the program key | 1.1 |
| `GetAllD2DStatus` | `<key>` | Run, enable and timing status of all programs | 1.2 |
| `D2DCommand` | `<id><key><CDATA><cmd>…` | Program key, enable, run-at-reboot, delete, run… | 1.4 |
| `GetSysConf` | `<name>[<flag>]` | Read any file under `/CONF` | 5.1 |
| `GetSysConfFiles` | none, or `<name><pattern>` | List every file under `/CONF` | 5.2 |
| `ClearConfiguration` | none | Wipe the configuration before a restore (**destructive**) | 2.2 |
| `Reboot` | optional `<code>` | Documented as empty. The console passes a firmware image path | 3 |
| `GetUserDirectory` | `<name><pattern>[<flag>1</flag>]` | List `/USER/…` | 5.4 |
| `GetUserFile` | `<name>` | Read a `/USER/…` file | 5.4 |
| `MakeUserDirectory` | `<name>` | mkdir under `/USER` | 5.4 |
| `RemoveUserDirectory` / `RemoveUserFile` | `<name>[<flag>]` | Delete under `/USER` | 5.4 |
| `MoveUserObject` | `<name><newName>` | Rename or move under `/USER` | 5.4 |
| `GetFSStat` | none | File-system usage | 5.5 |
| `GetNodeProps` | `<id>` | Node notes (read side of `/file/sysupload`) | 3.2 |
| `TestNetResource` | `<id><flag>` | Fire a network resource (1) or WOL entry (2) now | 4.1 |

(Other undocumented actions appear in the jar, for example `SetDeviceLinkMode`, `SaveFLPL`,
`AddUserFile`. They are outside this scope.)

---

## 1. Program editor ("D2D" triggers)

Classes: `ui.d2d.UDTriggerManager`, `UDTriggerPlatformISY`, `UDTrigger`, `UDTriggerId`,
`UDTriggerParser`, `UDTriggerStatusParser`, the `UDTrigger*`/`UDTriggerResponse*` entry classes,
`common.util.UDBitMask`, `upnp.UDProxyDevice` (`loadTriggers`, `getAllTriggerStatus`,
`saveTrigger`, `sendD2DCommand`).

### 1.1 Download: `GetAllD2D`  [bytecode, live]

Request: SOAP action `GetAllD2D` with no parameters (`<u:GetAllD2D …></u:GetAllD2D>`).

Response body (raw `text/xml`, not SOAP-wrapped) [live]:

```xml
<?xml version="1.0"?><key>8DC8F65D.75EF</key><triggers>
  <d2d><trigger>…program 1…</trigger></d2d>
  <d2d><trigger>…program 2…</trigger></d2d>
  …
</triggers>
```

* `<key>` is the current **program key**, an opaque concurrency token (§1.4). The console keeps it
  and sends it with every later program request.
* The console does not parse the document as a whole. It finds the substring between `<key>` and
  `</key>`, then feeds each `<d2d>…</d2d>` block separately to its parser [bytecode]. The blocks are
  **not** sorted by id [live].
* Each `<d2d>` block is byte-for-byte the content of `/CONF/D2D/<ID4HEX>.PGM`, which can also be
  read alone with `GetSysConf` [live]. For example, `GetSysConf /CONF/D2D/001C.PGM` returned the
  same `<d2d>…</d2d>` as the id-28 block.

**Id radix: important.** Inside the XML (`<id>`, `<parent>`, `<runif>` and other program-reference
actions, `<refid>`), ids are **decimal**. In URLs, file names, status replies and REST
(`/rest/programs`), the same ids are **4-digit uppercase hex** [live: `<id>27</id>` is REST
`001B`, `/CONF/D2D/001B.PGM`, status `<id>1B</id>`].

The root folder is id 1 ("My Programs", `<parent>0</parent>`) [live].

### 1.2 Status: `GetAllD2DStatus`  [bytecode, live]

Request: `<key>KEY</key>`. A wrong or empty key still returned the full status [live]. The key is
not checked on reads.

Response (raw XML):

```xml
<?xml version="1.0"?><d2d><all />
  <status><id>18</id><on /><nr /><r>261203 02:46:01</r><f>261203 02:46:01</f><s>31</s><nsr>261204 01:01:00</nsr></status>
  …
</d2d>
```

| Tag | Meaning (from `UDTriggerStatusParser`) |
|---|---|
| `id` | Program id, **hex** without zero-padding |
| `on` / `off` | Enabled / disabled |
| `rr` / `nr` | Run at reboot / not run at reboot |
| `r`, `f`, `nsr` | Last run, last finish, next scheduled run. Format `yyMMdd HH:mm:ss`; an empty element means none |
| `s` | Hex status byte. **High nibble**: 1 = unknown, 2 = **true**, 3 = **false**. **Low nibble**: 1 = idle, 2 = running Then, 3 = running Else, F = not loaded [bytecode labels; true/false/idle confirmed live] |

Events: the documented event control `_1` (Trigger) with action `0` carries a status update,
`1` means "re-read status" (`GetAllD2DStatus`), and `2` means "key changed" (the event content is the
new key). On action `2` the console reloads everything with `GetAllD2D`, unless the key equals the
one it already holds [bytecode `UPnPClientApplet.onTriggerStatus`].

Enable and run-at-boot flags are also stored as bitmaps in `/CONF/ENABLED.D2D` and
`/CONF/BOOTRUN.D2D` [live]. Each file holds 512 ASCII hex chars = 2048 bits, using the same encoding
as the delete mask in §1.4: bit `0x80 >> (id % 8)` of byte `id / 8`. Live `ENABLED.D2D` matched the
REST `enabled` flags exactly.

### 1.3 Program XML format  [bytecode writer + live samples]

One program, exactly as uploaded and stored. There is **no** XML declaration:

```xml
<d2d><trigger>
  <id>DEC</id><name>TEXT</name><parent>DEC</parent>
  [<folder />]
  <if>…conditions…</if>
  <then>…actions…</then>
  <else>…actions…</else>
  <comment>ESCAPED TEXT</comment>
</trigger></d2d>
```

Writer: `UDTrigger.toXml`. Order of elements on output: `id, name, parent, folder?, if, then, else, comment`. The controller
emits `name` before `parent` and the parser accepts any order [live]. Folders use the same element
with `<folder />`. A folder may have `<if>` conditions (folder conditions) and has empty `then` and
`else`.

* **Escaping.** `<comment>` goes through `UDUtil.encodeXmlText`: `& < > " \n` become `&amp; &lt; &gt; &quot; &#x0A;`.
  **`<name>` is written verbatim** with no escaping [bytecode]. A reimplementation should escape it
  anyway. Whether the controller decodes entities in names is an open question.
* **Conjunctions.** Inside `<if>`, every condition and every `<paren>` is **preceded** by `<and />`
  or `<or />`, including the first one. `<paren>…</paren>` nests a sub-expression with the same rule.
  An empty `<if></if>` means "always true".

**Conditions** (`<if>`), as seen live or in writer literals:

| Element | Shape |
|---|---|
| Node status | `<status id="ST" node="AA BB CC 1" op="IS"><val uom="51" prec="0">100</val></status>` |
| Node control | `<control op="IS" node="…" id="DON"[ ><p id=""><val uom=".." prec="..">v</val></p></control>` or `/>`] |
| Schedule | `<schedule>` with one of `<at>T</at>`, `<from>T</from><to>T</to>`, `<from>T</from><for>DUR</for>`, plus optional `<daysofweek><mon />…</daysofweek>`, `<daily />` |
| Time `T` | `<time>secs-since-midnight</time>`, `<sunrise>±secs</sunrise>`, `<sunset>±secs</sunset>`, `<date>…</date>`, `<day>…</day>`, `<lastruntime><refid>DEC</refid><seconds>n</seconds>[<daily />]</lastruntime>` |
| Duration `DUR` | `<hours>h</hours><minutes>m</minutes><seconds>s</seconds>`. Each part is optional |
| Variable | `<var id="6" type="2"><op>IS</op><val prec="0">1</val></var>`. The right-hand side may be `<var id=".." type=".."/>` instead of `<val>` |
| Program state | `<triggerref><refid>DEC</refid><true />` (or `<false />`) `</triggerref>` [inferred from literals `<triggerref><refid>…</refid><` + tag + ` />`] |
| Others | `<ir><code>…</code><op>…</op><control>…</control></ir>`, `<x10><hc/><uc/><cc/><op/></x10>`, `<elk>…</elk>`, `<inet><id/><control/><channel/><op/><action/></inet>`, `<comment>…</comment>` |

Comparison `op` values, which the parser accepts either way: `IS`/`=`, `ISNOT`/`!=`, `LT`/`<`, `LE`/`<=`,
`GT`/`>`, `GE`/`>=`. Conditions emit the word forms [live].

Examples checked live: `<time>10800</time>` = 03:00 (matches REST next run 3:00 AM).
`<sunset>-900</sunset>` = 15 min before sunset. `<to><time>77700</time></to>` = 21:35.
`uom` / `prec` follow the documented node `uom` and `prec` scheme (51 = percent).

**Actions** (`<then>`/`<else>`):

| Element | Shape |
|---|---|
| Node command | `<cmd id="DON" node="AA BB CC 1"></cmd>`, optionally with parameters `<p id=""><val uom="51" prec="0">25</val></p>` |
| Wait | `<wait>DUR[<random />]</wait>` |
| Repeat | `<repeat><every>DUR</every></repeat>` or `<repeat><for><times>n</times></for></repeat>` (`<random />` allowed) |
| Variable | `<var id="6" type="2"><op>EQ</op><val prec="0">1</val></var>`. `op` is the assignment or arithmetic operator |
| Program control | `<runif>DEC</runif>`, `<runthen>`, `<runelse>`, `<stop>`, `<enable>`, `<disable>`, `<rebootrun>`, `<rebootnotrun>` (decimal program id as content) |
| Network | `<net><cmd>6</cmd><parm>RESID</parm></net>` = run network resource. `<cmd>5</cmd>` = Wake-on-LAN entry [bytecode `UDTriggerResponseTypeNet`] |
| Notify | `<notify content="N">GROUPID</notify>` [inferred from literals `<notify content="…">…</notify>`] |
| System | `<sys><cmd>…</cmd></sys>` |
| Scene adjust | `<lp group="…"><ctl id="…"><rsp>…</rsp></ctl></lp>` (U7) or legacy `<ldp>…</ldp>` |
| Others | `<irr>`, `<zsm>`, `<elk>`, `<elkaudio>`, `<elkspeak>`, `<elktstat>`, `<comment>…</comment>` |

Actions have no conjunction tags.

### 1.4 Save sequence  [bytecode `UDTriggerManager.saveChangedTriggersTask`, `UDTriggerPlatformISY`]

All `D2DCommand` calls are SOAP to `/services` with this body:

```xml
<id>DEC-ID-or-0</id><key>KEY</key><CDATA><cmd>…command xml…</cmd></CDATA>
```

(`<CDATA>` is a literal element name, not an XML CDATA section.)

The console's "Save Changes" runs these steps in order:

1. **Take a new key.** The console makes `NEWKEY = String.format("%X.%04X", currentTimeMillis & 0xFFFFFFFF, randomExt)`,
   where `randomExt` = `currentTimeMillis & 0xFFFF` at console start. Example `8DC8F65D.75EF`.
   It sends `D2DCommand` with `<id>0</id><key>OLDKEY</key>` and cmd `<setKey>NEWKEY</setKey>`, and from
   then on uses `NEWKEY`.
2. **Upload each changed program** (new or edited; unchanged ones are skipped):
   ```
   POST /program/upload/%04X?key=NEWKEY        e.g. /program/upload/001C?key=8DC8F65D.75EF
   Content-Type: text/xml; charset="utf-8"
   Body: <d2d><trigger>…</trigger></d2d>         (UTF-8, no XML declaration)
   ```
   Same auth and header rules as §0.2. Success means HTTP 200 (`UDProxyDevice.saveTrigger`).
3. If the upload succeeds, two `D2DCommand`s go to that program (`<id>DEC</id>`, `<key>NEWKEY</key>`):
   * `<enable />` or `<disable />`
   * `<runAtReboot />` or `<notRunAtReboot />`. A **newly created** program always gets
     `<notRunAtReboot />`.
4. **Deletes**, if any program was removed: one `D2DCommand` with `<id>0</id><key>NEWKEY</key>` and cmd
   `<delete /><mask>HEX</mask>`, sent with the 300 s timeout. The mask encoding (`UDBitMask.appendReverseString`):
   a byte array of length `1 + maxId/8`. For each id, set bit `0x80 >> (id % 8)` of byte `id / 8`.
   Each byte is written as two uppercase hex digits. Example: deleting ids 3 and 10 gives `1020`.
5. **Publish.** `D2DCommand` `<id>0</id><key>NEWKEY</key>` with cmd
   `<broadcast /><setKey>NEWKEY2</setKey>`. NEWKEY2 is generated the same way. The controller then
   sends event `_1` / action `2` with the new key to the other clients [inferred from the event docs].

Other `D2DCommand` uses: run or stop from the summary table sends cmd `<runif />`, `<runthen />`,
`<runelse />`, `<stop />`, `<enable />`, `<disable />`, `<runAtReboot />` or `<notRunAtReboot />`
with the program's decimal `<id>` (`UDTriggerManager.getActionCommandXml`). REST
`/rest/programs/<id>/<cmd>` documents the same operations.

**`/program/delete/` is defined (`Constants.PROGRAM_DELETE_URL`) but never called** in 5.3.2. Programs
are deleted only through the D2D `<delete />` mask.

### 1.5 Program id allocation  [bytecode `UDTriggerId`, `UDTrigger.<init>`]

* The id space is `1 … maxTriggers-1`. `maxTriggers` comes from `/rest/config`
  `<triggers><maxTriggers>`, which is 2048 on this unit [live].
* **The client allocates ids.** On load, every id present in `GetAllD2D` is marked used. A new
  program or folder takes the lowest id ≥ 1 that is not marked used. Ids deleted earlier in the same
  editing session but not yet saved count as free and can be reused.
* So creating a program means: choose a free id, upload `/program/upload/<hex>` with that `<id>`,
  then enable or disable it. There is no "create" call.

**Confidence.** High for download (live), status (live), URLs and the sequence (bytecode). Medium
for the exact shapes of the less common condition and action elements (writer literals only). Not
verified: the upload response body, how the controller treats a stale or wrong key on upload, and
whether `setKey` is required at all.

---

## 2. Backup and restore of the whole ISY

The class named **`ui.modules.net.web.BackupRestore` is not the system backup.** It backs up the
*Web module* user files under `/USER/WEB` (see §2.3). The real system backup is
**`ui.sysconfig.SystemConfiguration`**, used together with `autoupdate.UDUpdater` and
`ui.autoupdate.UDUpdaterUI`.

### 2.1 Backup  [bytecode, live]

1. SOAP `GetSysConfFiles` with no params. Response [live]:
   ```xml
   <?xml version="1.0"?><dir name="/CONF"><entry>D2D/0001.PGM</entry>…<entry>NETWORK.CFG</entry>…</dir>
   ```
   Live it listed 234 entries: top-level `*.REC`, `*.CFG`, `*.VAR`, `*.D2D`, plus
   `D2D/`, `NODES/`, `SCENES/`, `NET/`, `MAIL/`, `BILLING/`.
2. For each `<entry>`, path = `@name + "/" + entry`, for example `/CONF/D2D/0001.PGM`. The console
   calls `GetSysConf <name>path</name>` and retries up to 3 times with a 1 s sleep. If any file
   fails, the backup aborts.
3. Every file goes into an **inner zip**. The entry name is the full path **with the leading slash**
   (`/CONF/D2D/0001.PGM`).
4. Each inner zip is placed in an **outer zip** file (the file the user saves, default name from
   `GUISystem.getBackupFileName`, `*-Backup*.zip`). There is one entry per controller, named
   `<device UUID with ':' replaced by '.'>.zip`.

Only `/CONF` is backed up. `/USER/WEB` (web module) and `/DEF` are not included.

### 2.2 Restore  [bytecode `SystemConfiguration.loadSysConfiguration`, `UDUpdater.update`]

For each entry (inner zip) in the outer zip:

1. SOAP **`ClearConfiguration`** with no params and the long timeout. This wipes the configuration.
   **Destructive. Not tested.**
2. The inner zip is unpacked to a temp file, then `UDUpdater.update(device, zip, isSysLoad=true)` runs:
   * **Validation.** The zip must contain `/CONF/0.UND` or `/CONF/NODES/UN0001.BIN`. Otherwise the
     restore stops with "Invalid system configuration file".
   * `mkdir` (`POST /file/mkdir…`): `/DEF`, then `/DEF/GLOBAL`, `/DEF/GLOBAL/I1`,
     `/DEF/GLOBAL/I1/{NLS,EDITOR,NODEDEF,LINKDEF}`, and `/DEF/F1`, `/DEF/F4`, `/DEF/F6`, each with
     `/I1` and `/I1/{NLS,EDITOR,NODEDEF,EMAP,LINKDEF}` (27 dirs total, in that order).
   * For every non-directory entry, in zip order:
     * If the path contains `/CONF/BILLING`, first `mkdir /CONF/BILLING/<3rd path token>`. This only
       happens when that token is an integer.
     * `POST /file/upload<entry path>?load=n` with the file bytes (op 0).
     * If the entry is `/CONF/NETWORK.CFG`, the console compares it with the live network config and
       may prompt the user. This is UI-only.
   * Finally SOAP `Reboot` with **no** `<code>` (empty body), then the client reconnects.

### 2.3 Web-module backup (`BackupRestore`, `/USER/WEB`)  [bytecode]

* List: `GetUserDirectory` (`<name>/USER/WEB</name><pattern>…</pattern>`). Children are elements with
  a `name` attribute, and the tag `dir` marks folders. Live the response was
  `<DirectoryListing></DirectoryListing>` because the directory is empty.
* Fetch each file with `GetUserFile <name>path</name>` (3 retries), then either zip it (entry name =
  path, folders as `path/` entries) or write it to the local file system.
* Restore or upload: `MakeUserDirectory` for folders, then `/file/upload<path>?load=n` for files
  (`addUserFile` uses op 0). Move: `MoveUserObject`. Delete: `RemoveUserDirectory` or `RemoveUserFile`.

**Confidence.** High for the call sequence and archive layout (bytecode) and for listing and
reading (live). Restore was not exercised. Whether `ClearConfiguration` also clears programs and
nodes in RAM, and exactly what the controller does with `?load=n` files on reboot, are inferred.

---

## 3. Firmware upgrade

### 3.1 Upgrade package upload  [bytecode `UDMenuSystem.applicationUpgrade`, `UDUpdater.update`]

**The console does not use `/file/sysupload` for firmware.** An upgrade is a zip from UDI. The
console either downloads it (`UDUpdater.getUpdateImage`, auto-update) or the user picks it. It is
then pushed with the same `/file/upload` mechanism as a restore, with `isSysLoad = false`:

1. **Validation.** The zip must contain `WEB/DRIVER.XML` or `/WEB/DRIVER.XML`. Its root `<udml>`
   holds `<app>` and `<platform>`, which must match the unit (`Insteon_UD994` ↔ `ISY-C-994`,
   `Insteon_UD99` ↔ `ISY-C-99`, `…992`, `…994Q`) (`ProductInfo.verifyUpdatePackage`). Otherwise the
   upgrade stops with "Invalid or incompatible upgrade file".
2. The same 27 `/DEF/...` `mkdir`s as in §2.2.
3. Every file entry is sent with `POST /file/upload/<entry>?load=n`. A leading `/` is added if the
   entry lacks one. Binary images are sent with `Content-Type: text/xml` (§0.2). The entry whose
   name contains `.img` is remembered.
4. SOAP **`Reboot`** with `<code>/path/of/the.img</code>`. The published WSDL declares `Reboot` as
   Empty, so the `<code>` parameter is undocumented. The controller presumably flashes that image on
   reboot [inferred].

### 3.2 What `/file/sysupload` actually is  [bytecode]

`UDProxyDevice.uploadSystemFile(category, name, bytes)` → `POST /file/sysupload/<category>/<name>`.
Spaces in `name` become `%20`. Its only caller is `saveNodeProperties`:
`POST /file/sysupload/nodenotes/<node address>`, which carries the node-notes XML.
The read side is SOAP `GetNodeProps <id>NODE</id>`. Same headers as §0.2. The `?load` flag is not
used.

**Confidence.** High (bytecode) for the URLs and order. Upgrade was not exercised. Open questions:
the exact zip layout of an official upgrade package, and whether newer firmware takes uploads in a
different order.

---

## 4. Network resources, Wake-on-LAN, notifications

All of these use a shared "grid" model (`ui.modules.net.NetGrid`, `device.model.net.NetConfig` /
`NetRule`). There is one **index file** of `<NetRule>` entries plus **one content file per rule**.
Reading uses `GetSysConf`. Writing uses `/file/upload` and `/file/delete`.

### 4.1 Network resources  [bytecode `ResourceConfig`, `ResourceRule`, `ResourceControlInfo`, `NetGrid.save`; live]

* Index: `/CONF/NET/RES.CFG` [live]:
  ```xml
  <NetConfig>
    <NetRule><name>office.sonos.pause</name><id>5</id><isModified>false</isModified>
      <ControlInfo><mode>Raw Text</mode><protocol>http</protocol><host>10.0.0.10</host><port>1400</port>
        <timeout>500</timeout><method>POST</method><encodeURLs>false</encodeURLs><useSNI>false</useSNI></ControlInfo>
    </NetRule>…
  </NetConfig>
  ```
  `mode` is one of `Raw Text`, `Binary`, `URL-Encoded`, `C Escaped`. `protocol` is `http` or `https`
  (other values exist for TCP/UDP [inferred]). `method` is `GET`, `POST` or `PUT`.
* Content: `/CONF/NET/<id>.RES` holds **the exact request bytes the controller will send**. For HTTP
  that is the request line `METHOD /path HTTP/1.1`, then `Host: host:port`,
  `User-Agent: Mozilla/4.0`, `Connection: Close`, `Content-Type`, `Content-Length` and any custom
  headers, then a blank line and the body [live, CRLF line ends]. The console's resource editor builds
  this text. For `Binary` mode the bytes are stored as given.
* `/CONF/NET/<n>.RCT` files also exist [live, binary: a small header, then host string, NUL-padded to
  138 bytes]. The console never reads or writes them. They are most likely compiled forms the
  controller builds when it loads `RES.CFG` [inferred]. Live, 39 `.RCT` files existed while
  `RES.CFG` listed only 2 resources.
* **Save sequence** (`NetGrid.save`):
  1. For each rule deleted since load: `POST /file/delete/CONF/NET/<id>.RES`.
  2. For each rule whose content changed: `POST /file/upload/CONF/NET/<id>.RES?load=n` (op 0).
  3. `POST /file/upload/CONF/NET/RES.CFG` **without** `?load=n` (op 1), so the controller reloads.
     The index is serialised **before** step 2 resets the flags, so a just-saved rule may be stored
     with `<isModified>true</isModified>`.
* New ids: `max(existing id) + 1`, chosen by the client (`NetGrid.getNextID`).
* Programs refer to resources as `<net><cmd>6</cmd><parm>ID</parm></net>`.
* Test fire: SOAP `TestNetResource` `<id>ID</id><flag>1</flag>`. The response body holds the
  remote's reply bytes [inferred]. This call has a side effect, so it was not tested.

### 4.2 Wake-on-LAN  [bytecode]

Same pattern: index `/CONF/NET/WOL.CFG` (absent on this unit, so a 404 [live]) and per-rule
`/CONF/NET/<id>.WOL`. Rule extras: `<mac>`, `<subnet>` (broadcast), `<password>`. Test with
`TestNetResource` `<flag>2</flag>`. Program action `<net><cmd>5</cmd><parm>ID</parm></net>`.

### 4.3 Notifications

**Groups / recipients** (`model.notifications.NotificationConfig`, `NotificationRule`, `NotificationsGrid` extends `NetGrid`):

* Index `/CONF/MAIL/NOTIF.CFG` [live]:
  `<NetConfig><NetRule><name>Group</name><id>1</id><isModified>true</isModified><email>a@example.com</email>…</NetRule></NetConfig>`
  (one `<email>` per address).
* Per-group file `/CONF/MAIL/<id>.NOT` holds the addresses as plain text, comma-separated
  (`EmailList`). Live it held a single address.
* Save: the same three steps as §4.1 (`/file/delete…/<id>.NOT`, `/file/upload…/<id>.NOT?load=n`, then
  `/file/upload/CONF/MAIL/NOTIF.CFG` with processing).
* Programs: `<notify content="CUSTOMID">GROUPID</notify>`. `content="0"` means the default message
  [inferred].

**Customised content** (the "Customizations" tab; `device.model.lists.UDManagedContentList` with
`UDContentMultiFileRepository("/CONF/MAIL", "NTC", "NOTIFICATION")`):

* List: SOAP `GetSysConf` `<name>/CONF/MAIL/NTCLIST.CFG</name><flag>0|1</flag>`. The name is built as
  `"%s/%sLIST.CFG"` (dir, ext). Flag 1 asks for the full content and 0 for a summary [inferred from
  `getSummaryContentList` / `getFullContentList`]. Live with no customisations the response was
  `<?xml version="1.0"?><list></list>`. Children are `<e id=".." name="..">…</e>`.
* Per-message file `/CONF/MAIL/<id>.NTC`:
  `<e id="N" name="TITLE"><val id="from">…</val><val id="subject">…</val><val id="body">…</val><val id="mtype">…</val></e>`
  Values are XML-escaped. `mtype` is presumably `text/plain`, `text/html` or `text/xml` [inferred
  from the dialog choices]. Bodies may contain `${alert.subject}`, `${sys.node.#.name}`,
  `${var.<type>.<id>}` and similar substitution tokens.
* Save: changed entries go to `POST /file/upload/CONF/MAIL/<id>.NTC` **with processing** (op 1), and
  removed ones to `POST /file/delete/CONF/MAIL/<id>.NTC`. **No list file is written.** The controller
  appears to build `NTCLIST.CFG` itself [inferred].
* **`/CONF/MAIL/NOTCUST.CFG` and `.CUS`**: the constants exist in `NetConfig`, but nothing in 5.3.2
  reads or writes them. They look like a legacy format. The file is absent on this unit (404) [live].

SMTP settings use the documented `GetSMTPConfig` / `SetSMTPConfig`. "Test" uses the documented
`SendTestEmail`.

**Related bonus** [bytecode]: variable name lists use the same repository with a single file.
`/CONF/INTEGER.VAR` and `/CONF/STATE.VAR` hold `<CList type="VAR_INT"><e id=".." name=".."/>…</CList>`,
read with `GetSysConf` and saved with `/file/upload…` with processing.

**Confidence.** High for file names, read path and formats (live). High for the save sequence
(bytecode). Writes were not exercised.

---

## 5. Generic file access

### 5.1 Read a config file: `GetSysConf`  [bytecode `UDProxyDevice.getSystemConfigurationFile`, live]

* SOAP action **`GetSysConf`**. Params: `<name>/CONF/…</name>`, plus an optional `<flag>0|1</flag>`
  (used only for the `*LIST.CFG` content lists, §4.3).
* Response: HTTP 200, `Content-Type: application/octet-stream`, the raw file bytes (text or binary),
  with no envelope. A missing file gives HTTP 404 and an HTML body.
* Live calls returned `.PGM`, `.D2D`, `.CFG`, `.RES`, `.NOT` and binary `.RCT` files.
* Plain `GET /CONF/<file>` returns 404 [live], so SOAP is the only read path for `/CONF`.

### 5.2 List config files: `GetSysConfFiles`  [bytecode, live]

No params, which gives the full recursive listing of `/CONF` (format in §2.1). The variant
`<name>DIR</name><pattern>GLOB</pattern>` exists (`getSystemConfiguration(String,String)`) but nothing
calls it.

### 5.3 Write, delete, mkdir: `/file/upload`, `/file/delete`, `/file/mkdir`  [bytecode]

See §0.2. Rules of thumb that follow from the console's own behaviour:

* For a whole-file replacement the controller should act on immediately (index files such as
  `RES.CFG` and `NOTIF.CFG`, `.NTC` content, variable name lists, `WEB.CFG`), upload **without**
  `?load=n`.
* For content files referenced by an index (`.RES`, `.NOT`, `.WOL`) and for bulk restore or upgrade
  writes, upload **with** `?load=n`. Then upload the index, or reboot.
* `/file/rmdir` is never used (§0.2).

### 5.4 User files (`/USER/...`)  [bytecode]

`GetUserDirectory` (`<name>`, `<pattern>`, optional `<flag>1</flag>`), `GetUserFile`, `MakeUserDirectory`,
`RemoveUserDirectory` / `RemoveUserFile` (`<name>`, plus `<flag>0|1</flag>` for the directory form,
likely meaning recursive [inferred]), and `MoveUserObject` (`<name>`, `<newName>`). Writes go
through `/file/upload/USER/WEB/…?load=n`. The web home page setting lives in `/CONF/WEB.CFG`
(`<WebserverConfig><Homepage>…</Homepage></WebserverConfig>`).

### 5.5 `GetFSStat`  [live]

No params. Returns
`<FSStat><total>…</total><free>…</free><used>…</used><bad>0</bad><reserved>…</reserved></FSStat>` (bytes).

---

## 6. Minimal C# recipes

* **Read all programs:** `GetAllD2D`, split on `<d2d>…</d2d>`, keep `<key>`. Remember that XML ids
  are decimal. Join with `GetAllD2DStatus` (hex ids) or REST `/rest/programs?subfolders=true`.
* **Save or create a program:** `D2DCommand setKey(new)` → `POST /program/upload/{id:X4}?key=new`
  → `D2DCommand <enable/>|<disable/>` → `D2DCommand <runAtReboot/>|<notRunAtReboot/>` →
  `D2DCommand <broadcast/><setKey>new2</setKey>`.
* **Delete programs:** within the same key session, `D2DCommand id=0 <delete /><mask>{bitmap}</mask>`.
* **Read any config file:** `GetSysConf <name>`.
* **Write a config file:** `POST /file/upload{path}` (add `?load=n` for content files), with Basic auth
  and an explicit `Content-Length`.

---

## 7. Open questions (need traffic capture or a live write test)

1. **`/program/upload` response:** what body and status come back on success and on failure (for
   example a bad XML or a stale `key`)? Is the `key` query parameter checked against the key set by
   `setKey`, and what happens if `setKey` is skipped?
2. **Does `/program/upload` take effect immediately** (program reloaded into the runtime), or only
   after the final `<broadcast/><setKey>`? Live, `/CONF/D2D/001C.PGM` (id 28) was present in
   `GetAllD2D` and `GetSysConfFiles` but **missing** from `GetAllD2DStatus` and `/rest/programs`,
   with its bit clear in `ENABLED.D2D`. This suggests a file can exist without being loaded.
3. **Name escaping:** the console writes `<name>` unescaped. Does the controller decode `&amp;` and
   similar entities in names, or store them literally?
4. **Response bodies** of `D2DCommand`, `/file/upload`, `/file/delete` and `/file/mkdir`. The console
   checks only for HTTP 200.
5. **Delete mask semantics:** is the mask length significant? Must it cover the highest id exactly?
   Does `<delete />` also remove the `.PGM` files and clear the bits in `ENABLED.D2D` and `BOOTRUN.D2D`?
6. **`ClearConfiguration` scope** and whether `?load=n` files written during a restore are all picked
   up by the plain `Reboot` that follows.
7. **Firmware `Reboot <code>`**: the exact path format the controller expects (with or without a
   leading `/`, the zip entry name as-is), and whether the controller deletes the image afterwards.
8. **`.RCT` files:** are they generated by the controller from `RES.CFG` and `.RES`? Live, 39 RCTs
   existed but only 2 resources were indexed, so it is unclear which store the runtime reads for
   `<net><cmd>6</cmd>` actions.
9. **`NTCLIST.CFG` `<flag>`** meaning (full or summary), and whether uploading a `.NTC` with processing
   regenerates that list.
10. **`<notify content="…">`** and `<triggerref>` exact shapes. These are reconstructed from writer
    literals only. Capture a program that uses each one.
11. **`TestNetResource` response** format (raw remote reply, or wrapped?).
12. **Portal or remote access:** `UDProxyDevice` prefixes `/file/*` paths with the portal base path.
    Confirm this if the backend will ever talk through a UDI portal.

---

## 8. Verified live (2026-12-03, firmware 5.3.2)

These were confirmed against the real controller with a throwaway, disabled program at id 2000
(`07D0`), which was created, edited and deleted. Afterwards every other program matched the pre-test
backup byte for byte.

* **`/program/upload/XXXX?key=K`**: answers HTTP 200 with an **empty body**. A new program is loaded
  at once: it appears in `/rest/programs` (disabled) without any further command. Open questions 1–2
  are answered.
* **`D2DCommand`**: answers with a SOAP 1.2 envelope `<UDIDefaultResponse><status>200</status><info>n/a</info></UDIDefaultResponse>`.
  `<setKey>`, `<enable/>`/`<disable/>`, `<notRunAtReboot/>`, `<delete/><mask>` and `<broadcast/><setKey>` all
  behave as §1.4 describes. Open question 4 is answered for D2D.
* **Delete mask**: confirmed. Bit `0x80 >> (id % 8)` of byte `id / 8`, uppercase hex, length
  `1 + maxId/8`, deleted exactly id 2000 and nothing else. Open question 5 is answered for `.PGM`
  removal.
* **Transport quirk (important)**: the 994 drops (closes without replying) a new connection opened
  immediately after the previous POST's connection closed (`HttpIOException: ResponseEnded`). Leaving
  about 400 ms between POSTs eliminates the drops. It also refuses connections when several requests
  arrive at once. ISY Console therefore sends at most 2 requests at a time and serialises POSTs.
  Every D2D state command and the program upload are idempotent, so they are retried.
