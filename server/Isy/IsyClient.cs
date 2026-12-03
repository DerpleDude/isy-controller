using System.Globalization;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Microsoft.Extensions.Options;

namespace IsyConsole.Isy;

/// <summary>Thin typed wrapper over the ISY994 REST (and, for reboot, SOAP) API.</summary>
public sealed partial class IsyClient(
    HttpClient http, IHttpClientFactory clients, IOptions<IsyOptions> options, ILogger<IsyClient> log)
{
    public const string FreshConnectionClient = "isy-fresh";

    private const string SoapService = "urn:udi-com:service:X_Insteon_Lighting_Service:1";
    private static readonly DateTime IsyEpoch = new(1900, 1, 1, 0, 0, 0, DateTimeKind.Unspecified);

    public static readonly IReadOnlySet<string> NodeCommands =
        new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "DON", "DOF", "DFON", "DFOF", "BRT", "DIM", "QUERY" };

    public static readonly IReadOnlySet<string> ProgramCommands =
        new HashSet<string>(StringComparer.Ordinal)
        {
            "run", "runThen", "runElse", "stop", "enable", "disable", "enableRunAtStartup", "disableRunAtStartup",
        };

    // ---------------------------------------------------------------- nodes & scenes

    public async Task<NodesResponse> GetNodesAsync(CancellationToken ct)
    {
        var nodesTask = GetXmlAsync("rest/nodes", ct);
        var statusTask = GetXmlAsync("rest/status", ct);
        var (nodesXml, statusXml) = (await nodesTask, await statusTask);

        var status = statusXml.Elements("node").ToDictionary(
            n => (string?)n.Attribute("id") ?? "",
            n => n.Elements("property").Select(ParseProperty).ToDictionary(p => p.Id));

        var folders = nodesXml.Elements("folder")
            .Select(f => new IsyFolder(Text(f, "address")!, Text(f, "name") ?? "", Text(f, "parent")))
            .ToList();

        var nodes = nodesXml.Elements("node").Select(n =>
        {
            var address = Text(n, "address")!;
            var props = status.TryGetValue(address, out var s)
                ? s
                : n.Elements("property").Select(ParseProperty).ToDictionary(p => p.Id);
            var nodeDefId = (string?)n.Attribute("nodeDefId");
            return new IsyNode(
                address,
                Text(n, "name") ?? address,
                Text(n, "parent"),
                nodeDefId,
                Text(n, "type"),
                ClassifyNode(nodeDefId, props),
                !string.Equals(Text(n, "enabled"), "false", StringComparison.OrdinalIgnoreCase),
                props.TryGetValue("ERR", out var err) && err.Value != "0",
                Text(n, "pnode"),
                props,
                SettingsFor(nodeDefId));
        }).ToList();

        var scenes = nodesXml.Elements("group").Select(g => new IsyScene(
            Text(g, "address")!,
            Text(g, "name") ?? "",
            Text(g, "parent"),
            g.Element("members")?.Elements("link")
                .Select(l => new SceneMember(l.Value.Trim(), (string?)l.Attribute("type") == "16"))
                .ToList() ?? [])).ToList();

        return new NodesResponse(folders, nodes, scenes);
    }

    /// <summary>Which of OL / RR / BL a node type accepts (Insteon node definitions in the 5.3.2 console).</summary>
    internal static string[] SettingsFor(string? nodeDefId)
    {
        var def = nodeDefId ?? "";
        if (def.StartsWith("RemoteLinc", StringComparison.Ordinal) || def.StartsWith("BinaryControl", StringComparison.Ordinal)
            || def.StartsWith("RelayLampOnly", StringComparison.Ordinal))
            return [];
        if (def.StartsWith("DimmerLampOnly", StringComparison.Ordinal) || def.StartsWith("DimmerMotorSwitch", StringComparison.Ordinal))
            return ["OL", "RR"];
        if (def.Contains("Dimmer", StringComparison.Ordinal)) return ["OL", "RR", "BL"];
        if (def.StartsWith("Relay", StringComparison.Ordinal) || def.StartsWith("KeypadRelay", StringComparison.Ordinal)) return ["BL"];
        return [];
    }

    private static string ClassifyNode(string? nodeDefId, IReadOnlyDictionary<string, NodeProperty> props)
    {
        var def = nodeDefId ?? "";
        if (def.Contains("Dimmer", StringComparison.OrdinalIgnoreCase) || def.Contains("Fan", StringComparison.OrdinalIgnoreCase))
            return "dimmer";
        if (def.Contains("Relay", StringComparison.OrdinalIgnoreCase) || def.Contains("OnOff", StringComparison.OrdinalIgnoreCase))
            return "relay";
        if (def.Length == 0 && props.ContainsKey("OL"))
            return "dimmer";
        return "readonly";
    }

    /// <summary>Sends a device or scene command. <paramref name="value"/> is the raw 0–255 level for DON.</summary>
    public async Task SendNodeCommandAsync(string address, string command, int? value, CancellationToken ct)
    {
        if (!NodeCommands.Contains(command))
            throw new IsyException($"Unsupported command '{command}'.", 400);

        var addr = Uri.EscapeDataString(address);
        var path = command.Equals("QUERY", StringComparison.OrdinalIgnoreCase)
            ? $"rest/query/{addr}"
            : $"rest/nodes/{addr}/cmd/{command.ToUpperInvariant()}" + (value is { } v ? $"/{Math.Clamp(v, 0, 255)}" : "");
        await RestCommandAsync(path, ct);
    }

    /// <summary>
    /// Local device settings the console edits on the device panel: On Level (percent, uom 51), Ramp Rate
    /// (index 0–31, uom 25) and LED backlight (percent, uom 51). Sent as /rest/nodes/ADDR/cmd/CMD/VALUE/UOM,
    /// which the controller writes into the device's own memory over Insteon.
    /// </summary>
    public Task SetNodeSettingAsync(string address, string setting, int value, CancellationToken ct)
    {
        var (uom, min, max) = setting switch
        {
            "OL" => (51, 0, 100),
            "RR" => (25, 0, 31),
            "BL" => (51, 0, 100),
            _ => throw new IsyException($"Unsupported setting '{setting}'.", 400),
        };
        if (value < min || value > max) throw new IsyException($"{setting} must be between {min} and {max}.", 400);
        return RestCommandAsync($"rest/nodes/{Uri.EscapeDataString(address)}/cmd/{setting}/{value}/{uom}", ct);
    }

    // ---------------------------------------------------------------- scenes (documented SOAP + /rest/links)

    /// <summary>Every controller of a scene with each responder's link parameters (On Level, Ramp Rate, ...).</summary>
    public async Task<IReadOnlyList<SceneController>> GetSceneLinksAsync(string scene, CancellationToken ct)
    {
        var xml = await GetXmlAsync($"rest/links/groups/{Uri.EscapeDataString(scene)}", ct);
        return xml.Descendants("ctl").Select(c => new SceneController(
            (string?)c.Attribute("id") ?? "",
            c.Element("rsp")?.Elements("link").Select(l => new SceneLink(
                (string?)l.Attribute("node") ?? "",
                (string?)l.Attribute("linkdef") ?? "",
                (string?)l.Attribute("type") == "native",
                l.Elements("p").Select(pp => new LinkParam(
                    (string?)pp.Attribute("id") ?? "",
                    pp.Element("val")?.Value ?? "",
                    (string?)pp.Element("val")?.Attribute("uom") ?? "")).ToList())).ToList() ?? [])).ToList();
    }

    /// <summary>
    /// Changes a responder's settings for one controller of a scene, the way the console's link editor does:
    /// GET /rest/links/groups/S/controllers/C/responders/R/update/linkdef/LD?OL.51=80&amp;RR.25=31.
    /// Every parameter of the link is sent; ones not in <paramref name="values"/> keep their current value.
    /// </summary>
    public async Task UpdateSceneResponderAsync(string scene, string controller, string responder, IReadOnlyDictionary<string, int> values, CancellationToken ct)
    {
        var link = (await GetSceneLinksAsync(scene, ct))
            .FirstOrDefault(c => c.Controller == controller)?.Responders.FirstOrDefault(r => r.Node == responder)
            ?? throw new IsyException("That device isn't a responder of this controller in the scene.", 404);
        foreach (var key in values.Keys)
            if (link.Params.All(p => p.Id != key)) throw new IsyException($"This link has no '{key}' setting.", 400);

        var query = string.Join("&", link.Params.Select(p =>
            $"{Uri.EscapeDataString(p.Id)}.{Uri.EscapeDataString(p.Uom)}={(values.TryGetValue(p.Id, out var v) ? v.ToString(CultureInfo.InvariantCulture) : Uri.EscapeDataString(p.Value))}"));
        var path = $"rest/links/groups/{Uri.EscapeDataString(scene)}/controllers/{Uri.EscapeDataString(controller)}" +
                   $"/responders/{Uri.EscapeDataString(responder)}/update/linkdef/{Uri.EscapeDataString(link.LinkDef)}?{query}";
        await RestCommandAsync(path, ct);
    }

    /// <summary>New scene with a random unused id in 1–65535, as the console does (UDControlPoint.getUniqueGroupID).</summary>
    public async Task<string> CreateSceneAsync(string name, string? folder, CancellationToken ct)
    {
        var nodes = await GetNodesAsync(ct);
        var taken = nodes.Folders.Select(f => f.Address).Concat(nodes.Scenes.Select(g => g.Address)).Concat(nodes.Nodes.Select(n => n.Address)).ToHashSet();
        string id;
        do id = Random.Shared.Next(1, 65536).ToString(CultureInfo.InvariantCulture); while (taken.Contains(id));

        await SoapCommandAsync("AddGroup", $"<id>{id}</id><name>{XmlText(ValidName(name))}</name><flag>4</flag>", ct);
        if (!string.IsNullOrEmpty(folder)) await SetParentAsync(id, 2, folder, ct);
        return id;
    }

    public Task RenameSceneAsync(string scene, string name, CancellationToken ct) =>
        SoapCommandAsync("RenameGroup", $"<id>{XmlText(scene)}</id><name>{XmlText(ValidName(name))}</name>", ct);

    public Task DeleteSceneAsync(string scene, CancellationToken ct) =>
        SoapCommandAsync("RemoveGroup", $"<id>{XmlText(scene)}</id>", ct);

    /// <summary>Adds a device to a scene as controller (16) or responder (32); also changes an existing member's role.</summary>
    public Task AddToSceneAsync(string scene, string node, bool controller, CancellationToken ct) =>
        SoapCommandAsync("MoveNode", $"<node>{XmlText(node)}</node><group>{XmlText(scene)}</group><flag>{(controller ? 16 : 32)}</flag>", ct);

    public Task RemoveFromSceneAsync(string scene, string node, CancellationToken ct) =>
        SoapCommandAsync("RemoveFromGroup", $"<node>{XmlText(node)}</node><group>{XmlText(scene)}</group>", ct);

    public Task RenameNodeAsync(string node, string name, CancellationToken ct) =>
        SoapCommandAsync("RenameNode", $"<id>{XmlText(node)}</id><name>{XmlText(ValidName(name))}</name>", ct);

    /// <summary>Moves a device (1) or scene (2) into a folder, or to the top level when folder is empty.</summary>
    public Task SetParentAsync(string node, int nodeType, string? folder, CancellationToken ct) =>
        SoapCommandAsync("SetParent", string.IsNullOrEmpty(folder)
            ? $"<node>{XmlText(node)}</node><nodeType>{nodeType}</nodeType>"
            : $"<node>{XmlText(node)}</node><nodeType>{nodeType}</nodeType><parent>{XmlText(folder)}</parent><parentType>3</parentType>", ct);

    /// <summary>A state-changing documented SOAP call; fails unless the controller answers status 200. Never retried.</summary>
    private async Task SoapCommandAsync(string action, string innerXml, CancellationToken ct)
    {
        var body = await SoapAsync(action, innerXml, ct, retry: false);
        log.LogInformation("{Action} {Params} -> {Body}", action, innerXml, Truncate(body, 200));
        var status = StatusRegex().Match(body);
        if (status.Success && status.Groups[1].Value != "200")
            throw new IsyException($"The controller refused {action} (status {status.Groups[1].Value}).");
    }

    private static string ValidName(string name)
    {
        var n = name.Trim();
        if (n.Length == 0) throw new IsyException("A name is required.", 400);
        if (n.Length > 64) throw new IsyException("Names can be at most 64 characters.", 400);
        return n;
    }

    private static string XmlText(string s) => s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");

    [GeneratedRegex(@"<status>(\d+)</status>")] private static partial Regex StatusRegex();

    // ---------------------------------------------------------------- adding devices (documented SOAP)
    // Link options (NodeOperationsFlag; console UDLinkOptions):
    //   1 = remove existing links (console default), 3 = add devices found in links and keep existing links,
    //   4 = add devices found in links and remove existing links.

    private static int LinkOption(int option) =>
        option is 1 or 3 or 4 ? option : throw new IsyException("Link option must be 1, 3 or 4.", 400);

    /// <summary>
    /// Insteon address as the console sends it (InsteonOps.formatNodeAddress): hex bytes separated by
    /// spaces without leading zeros, e.g. "1A.2B.03" → "1A 2B 3".
    /// </summary>
    internal static string FormatInsteonAddress(string input)
    {
        var raw = input.Trim().ToUpperInvariant();
        string[] parts = raw.Contains('.') || raw.Contains(' ') || raw.Contains(':')
            ? raw.Split(['.', ' ', ':'], StringSplitOptions.RemoveEmptyEntries)
            : raw.Length == 6 ? [raw[..2], raw[2..4], raw[4..]] : [];
        if (parts.Length != 3 || parts.Any(p => p.Length is < 1 or > 2 || !int.TryParse(p, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out _)))
            throw new IsyException("Enter the Insteon address printed on the device, like 1A.2B.3C.", 400);
        return string.Join(' ', parts.Select(p => int.Parse(p, NumberStyles.HexNumber, CultureInfo.InvariantCulture).ToString("X", CultureInfo.InvariantCulture)));
    }

    /// <summary>New INSTEON Device: adds a device by address with the device type auto-discovered.</summary>
    public async Task<string> AddDeviceAsync(string address, string? name, int option, CancellationToken ct)
    {
        var id = FormatInsteonAddress(address);
        var nameXml = string.IsNullOrWhiteSpace(name) ? "" : $"<name>{XmlText(ValidName(name))}</name>";
        await SoapCommandAsync("AddNode", $"<id>{id}</id>{nameXml}<flag>{LinkOption(option)}</flag>", ct);
        return id;
    }

    /// <summary>Start Linking: the modem listens for devices whose Set button is pressed. Progress arrives as "linker" events.</summary>
    public Task StartLinkingAsync(int option, CancellationToken ct) =>
        SoapCommandAsync("DiscoverNodes", $"<flag>{LinkOption(option)}</flag>", ct);

    /// <summary>Finish: stops linking; the found devices are then added using the link option.</summary>
    public Task StopLinkingAsync(int option, CancellationToken ct) =>
        SoapCommandAsync("CancelNodesDiscovery", $"<flag>{LinkOption(option)}</flag>", ct);

    // ---------------------------------------------------------------- programs

    public async Task<IReadOnlyList<IsyProgram>> GetProgramsAsync(CancellationToken ct)
    {
        var xml = await GetXmlAsync("rest/programs?subfolders=true", ct);
        return xml.Elements("program").Select(p => new IsyProgram(
            (string?)p.Attribute("id") ?? "",
            (string?)p.Attribute("parentId"),
            Text(p, "name") ?? "",
            Bool(p.Attribute("folder")),
            Bool(p.Attribute("status")),
            p.Attribute("enabled") is null || Bool(p.Attribute("enabled")),
            Bool(p.Attribute("runAtStartup")),
            (string?)p.Attribute("running"),
            NormalizeSpaces(Text(p, "lastRunTime")),
            NormalizeSpaces(Text(p, "lastFinishTime")),
            NormalizeSpaces(Text(p, "nextScheduledRunTime")))).ToList();
    }

    public Task SendProgramCommandAsync(string id, string command, CancellationToken ct)
    {
        if (!ProgramCommands.Contains(command))
            throw new IsyException($"Unsupported program command '{command}'.", 400);
        if (!HexId().IsMatch(id))
            throw new IsyException("Invalid program id.", 400);
        return RestCommandAsync($"rest/programs/{id}/{command}", ct);
    }

    // ---------------------------------------------------------------- variables

    public async Task<IReadOnlyList<IsyVariable>> GetVariablesAsync(CancellationToken ct)
    {
        var result = new List<IsyVariable>();
        foreach (var type in new[] { 1, 2 })
        {
            var defsTask = GetXmlAsync($"rest/vars/definitions/{type}", ct);
            var valsTask = GetXmlAsync($"rest/vars/get/{type}", ct);
            var (defs, vals) = (await defsTask, await valsTask);

            var values = vals.Elements("var").ToDictionary(v => (int)v.Attribute("id")!);
            foreach (var e in defs.Elements("e"))
            {
                var id = (int)e.Attribute("id")!;
                values.TryGetValue(id, out var v);
                result.Add(new IsyVariable(
                    type,
                    id,
                    (string?)e.Attribute("name") ?? $"var {id}",
                    Long(v?.Element("val")),
                    Long(v?.Element("init")),
                    (int)Long(v?.Element("prec")),
                    ParseVarTimestamp(v?.Element("ts")?.Value)));
            }
        }
        return result;
    }

    /// <summary>Sets the current value (<paramref name="init"/> false) or the initial value of a variable.</summary>
    public Task SetVariableAsync(int type, int id, long value, bool init, CancellationToken ct)
    {
        if (type is not (1 or 2)) throw new IsyException("Variable type must be 1 (integer) or 2 (state).", 400);
        return RestCommandAsync($"rest/vars/{(init ? "init" : "set")}/{type}/{id}/{value}", ct);
    }

    // ---------------------------------------------------------------- system

    public async Task<SystemInfo> GetSystemInfoAsync(CancellationToken ct)
    {
        var configTask = GetXmlAsync("rest/config", ct);
        var timeTask = GetXmlAsync("rest/time", ct);
        var networkTask = GetXmlAsync("rest/network", ct);
        var sysTask = GetXmlAsync("rest/sys", ct);
        var (config, time, network, sys) = (await configTask, await timeTask, await networkTask, await sysTask);

        var iface = network.Element("Interface");
        return new SystemInfo(
            config.Element("root")?.Element("name")?.Value,
            config.Element("root")?.Element("id")?.Value,
            config.Element("product")?.Element("desc")?.Value,
            Text(config, "platform"),
            Text(config, "app_full_version") ?? Text(config, "app_version"),
            Text(config, "build_timestamp"),
            Text(config, "security"),
            IsyTime(Text(time, "NTP")),
            int.TryParse(Text(time, "TMZOffset"), out var tz) ? tz : null,
            BoolText(Text(time, "DST")),
            IsyTime(Text(time, "Sunrise")),
            IsyTime(Text(time, "Sunset")),
            Text(time, "Lat"),
            Text(time, "Long"),
            iface?.Element("ip")?.Value,
            iface is null ? null : Bool(iface.Attribute("isDHCP")),
            network.Element("WebServer")?.Element("httpPort")?.Value,
            network.Element("WebServer")?.Element("httpsPort")?.Value,
            Text(sys, "NTPHost"),
            BoolText(Text(sys, "NTPEnabled")),
            BoolText(Text(sys, "QueryOnInit")),
            config.Element("features")?.Elements("feature")
                .Select(f => new Feature(Text(f, "id") ?? "", Text(f, "desc") ?? "", BoolText(Text(f, "isInstalled")) == true))
                .ToList() ?? []);
    }

    /// <summary>Asks every device for its current state. Generates Insteon traffic but changes nothing.</summary>
    public Task QueryAllAsync(CancellationToken ct) => RestCommandAsync("rest/query", ct);

    /// <summary>Reboots the controller. There is no REST equivalent, so this uses the SOAP service.</summary>
    public Task RebootAsync(CancellationToken ct) => SoapAsync("Reboot", "", ct);

    // ---------------------------------------------------------------- program definitions (read-only)

    /// <summary>
    /// Downloads every program's If/Then/Else logic with the undocumented SOAP action GetAllD2D
    /// (see docs/isy-api/console-protocol.md §1.1). Read-only.
    /// </summary>
    public async Task<ProgramDefinitions> GetProgramDefinitionsAsync(CancellationToken ct)
    {
        var body = await SoapAsync("GetAllD2D", "", ct);
        var (key, programs, errors) = ProgramParser.ParseAll(body);
        return new ProgramDefinitions(key, programs, errors);
    }

    // ---------------------------------------------------------------- configuration files (backup / restore)
    // docs/isy-api/console-protocol.md §2 and §5. Reads are SOAP GetSysConfFiles / GetSysConf (raw bytes);
    // writes are POST /file/mkdir and /file/upload, exactly as the console's UDUpdater does them.

    /// <summary>Every file under /CONF, as absolute paths like "/CONF/D2D/0001.PGM".</summary>
    public async Task<IReadOnlyList<string>> ListConfigFilesAsync(CancellationToken ct)
    {
        var body = await SoapAsync("GetSysConfFiles", "", ct);
        var dir = XDocument.Parse(body).Root ?? throw new IsyException("Empty file list from the controller.");
        var root = ((string?)dir.Attribute("name") ?? "/CONF").TrimEnd('/');
        return dir.Elements("entry").Select(e => $"{root}/{e.Value.Trim().TrimStart('/')}").ToList();
    }

    /// <summary>Raw bytes of one /CONF file (SOAP GetSysConf answers with the bytes, no envelope).</summary>
    public Task<byte[]> ReadConfigFileAsync(string path, CancellationToken ct)
    {
        var inner = $"<name>{XmlText(path)}</name>";
        return ExecuteAsync(() => SoapRequest("GetSysConf", inner), $"GetSysConf {path}", retry: true,
            (resp, token) => resp.Content.ReadAsByteArrayAsync(token), ct, ReadGap);
    }

    /// <summary>DESTRUCTIVE: wipes the controller's configuration (first step of a restore).</summary>
    public Task ClearConfigurationAsync(CancellationToken ct) => SoapCommandAsync("ClearConfiguration", "", ct);

    public Task MakeDirectoryAsync(string path, CancellationToken ct) =>
        ExecuteAsync(() => new HttpRequestMessage(HttpMethod.Post, $"file/mkdir{path}"), $"mkdir {path}", retry: true,
            (resp, token) => resp.Content.ReadAsStringAsync(token), ct);

    /// <summary>Stores a file without the controller processing it (?load=n); the reboot after a restore loads everything.</summary>
    public Task UploadFileAsync(string path, byte[] content, CancellationToken ct) =>
        ExecuteAsync(() =>
        {
            var req = new HttpRequestMessage(HttpMethod.Post, $"file/upload{path}?load=n") { Content = new ByteArrayContent(content) };
            req.Content.Headers.TryAddWithoutValidation("Content-Type", "text/xml; charset=\"utf-8\"");
            return req;
        }, $"upload {path}", retry: true, (resp, token) => resp.Content.ReadAsStringAsync(token), ct);

    private static HttpRequestMessage SoapRequest(string action, string innerXml)
    {
        var body = $"""<s:Envelope><s:Body><u:{action} xmlns:u="{SoapService}">{innerXml}</u:{action}></s:Body></s:Envelope>""";
        var req = new HttpRequestMessage(HttpMethod.Post, "services") { Content = new StringContent(body, Encoding.UTF8, "text/xml") };
        req.Headers.TryAddWithoutValidation("SOAPACTION", $"\"{SoapService}#{action}\"");
        return req;
    }

    // ---------------------------------------------------------------- program editing (writes)
    // Sequence from the Java console (docs/isy-api/console-protocol.md §1.4):
    //   D2DCommand <setKey>NEW</setKey>  →  POST /program/upload/XXXX?key=NEW  →  D2DCommand <enable/>|<disable/>
    //   →  D2DCommand <runAtReboot/>|<notRunAtReboot/>  →  [D2DCommand <delete/><mask>]  →  D2DCommand <broadcast/><setKey>NEW2</setKey>

    private static readonly SemaphoreSlim ProgramWriteLock = new(1, 1);
    private static readonly int KeyExtension = (int)(Environment.TickCount64 & 0xFFFF);

    /// <summary>Program key in the console's format "%X.%04X" (time-based, plus a per-process suffix).</summary>
    private static string NewProgramKey() =>
        $"{(uint)(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() & 0xFFFFFFFF):X}.{KeyExtension:X4}";

    public sealed record ProgramSaveResult(string Id, string Key);

    /// <summary>
    /// Creates (id null) or replaces one program or folder. <paramref name="expectedKey"/> is the key the
    /// caller loaded; if programs changed since then the save is refused instead of overwriting them.
    /// </summary>
    public async Task<ProgramSaveResult> SaveProgramAsync(
        System.Text.Json.Nodes.JsonObject program, string? id, string expectedKey, bool enabled, bool runAtStartup, CancellationToken ct)
    {
        await ProgramWriteLock.WaitAsync(ct);
        try
        {
            var current = await LoadForWriteAsync(expectedKey, ct);
            var used = current.Programs.Select(p => p["decId"]!.GetValue<int>()).ToHashSet();

            int dec;
            if (id is null)
            {
                dec = Enumerable.Range(1, MaxProgramId(current) - 1).FirstOrDefault(i => !used.Contains(i));
                if (dec == 0) throw new IsyException("The controller has no free program slots.", 409);
            }
            else
            {
                dec = ProgramWriter.FromHex(id);
                if (dec < 1 || dec >= 2048) throw new IsyException("Invalid program id.", 400);
            }
            if (dec == 1) throw new IsyException("The root folder can't be changed.", 400);

            program["id"] = ProgramParser.Hex(dec);
            var xml = ProgramWriter.Write(program);
            // Reject anything the parser can't read back the same way: never upload a program we can't display.
            ProgramParser.ParseProgram(XElement.Parse(xml));

            var key = NewProgramKey();
            await D2DCommandAsync(0, current.Key!, $"<setKey>{key}</setKey>", ct);
            await UploadProgramAsync(dec, key, xml, ct);
            await D2DCommandAsync(dec, key, enabled ? "<enable />" : "<disable />", ct);
            await D2DCommandAsync(dec, key, runAtStartup ? "<runAtReboot />" : "<notRunAtReboot />", ct);
            var published = NewProgramKey();
            await D2DCommandAsync(0, key, $"<broadcast /><setKey>{published}</setKey>", ct);
            return new ProgramSaveResult(ProgramParser.Hex(dec), published);
        }
        finally
        {
            ProgramWriteLock.Release();
        }
    }

    /// <summary>Deletes programs or folders (hex ids) with the console's delete bit mask.</summary>
    public async Task<string> DeleteProgramsAsync(IReadOnlyCollection<string> ids, string expectedKey, CancellationToken ct)
    {
        await ProgramWriteLock.WaitAsync(ct);
        try
        {
            var current = await LoadForWriteAsync(expectedKey, ct);
            var existing = current.Programs.ToDictionary(p => p["decId"]!.GetValue<int>());
            var decs = ids.Select(ProgramWriter.FromHex).Distinct().ToList();
            foreach (var d in decs)
            {
                if (d == 1) throw new IsyException("The root folder can't be deleted.", 400);
                if (!existing.ContainsKey(d)) throw new IsyException($"Program {ProgramParser.Hex(d)} doesn't exist.", 404);
                var children = current.Programs.Where(p => p["parentId"]?.GetValue<string>() == ProgramParser.Hex(d)).Select(p => p["decId"]!.GetValue<int>());
                if (children.Except(decs).Any())
                    throw new IsyException($"Folder '{existing[d]["name"]}' isn't empty.", 409);
            }

            var key = NewProgramKey();
            await D2DCommandAsync(0, current.Key!, $"<setKey>{key}</setKey>", ct);
            await D2DCommandAsync(0, key, $"<delete /><mask>{DeleteMask(decs)}</mask>", ct);
            var published = NewProgramKey();
            await D2DCommandAsync(0, key, $"<broadcast /><setKey>{published}</setKey>", ct);
            return published;
        }
        finally
        {
            ProgramWriteLock.Release();
        }
    }

    /// <summary>UDBitMask: byte[1 + maxId/8], bit 0x80 &gt;&gt; (id % 8) of byte id / 8, as uppercase hex.</summary>
    internal static string DeleteMask(IReadOnlyCollection<int> ids)
    {
        var bytes = new byte[1 + ids.Max() / 8];
        foreach (var id in ids) bytes[id / 8] |= (byte)(0x80 >> (id % 8));
        return Convert.ToHexString(bytes);
    }

    private static int MaxProgramId(ProgramDefinitions _) => 2048;

    /// <summary>Loads all programs, checks the caller's key, and keeps a backup copy before any change.</summary>
    private async Task<ProgramDefinitions> LoadForWriteAsync(string expectedKey, CancellationToken ct)
    {
        var raw = await SoapAsync("GetAllD2D", "", ct);
        var (key, programs, errors) = ProgramParser.ParseAll(raw);
        if (key is null) throw new IsyException("The controller didn't return a program key.");
        if (!string.Equals(key, expectedKey, StringComparison.Ordinal))
            throw new IsyException("Programs were changed elsewhere since you loaded them. Reload, then make your change again.", 409);
        await BackupProgramsAsync(raw, ct);
        return new ProgramDefinitions(key, programs, errors);
    }

    private async Task BackupProgramsAsync(string raw, CancellationToken ct)
    {
        var dir = Path.Combine(options.Value.DataDirectory, "backups", "programs");
        Directory.CreateDirectory(dir);
        var file = Path.Combine(dir, $"programs-{DateTime.Now:yyyyMMdd-HHmmss-fff}.xml");
        await File.WriteAllTextAsync(file, raw, ct);
        log.LogInformation("Backed up all programs to {File}", file);
    }

    private async Task D2DCommandAsync(int decId, string key, string cmd, CancellationToken ct)
    {
        string body;
        try
        {
            // Every D2D command used here sets a state (key, enable, run-at-reboot, delete mask), so repeating it is
            // harmless; the ISY often drops the connection right after a program upload while it loads the program.
            body = await SoapAsync("D2DCommand", $"<id>{decId}</id><key>{key}</key><CDATA><cmd>{cmd}</cmd></CDATA>", ct, retry: true);
        }
        catch (IsyException ex)
        {
            throw new IsyException($"The controller refused program command {cmd}: {ex.Message}", ex.StatusCode);
        }
        log.LogInformation("D2DCommand id={Id} {Cmd} -> {Body}", decId, cmd, Truncate(body, 200));
    }

    private async Task UploadProgramAsync(int decId, string key, string xml, CancellationToken ct)
    {
        var path = $"program/upload/{decId:X4}?key={Uri.EscapeDataString(key)}";
        var body = await ExecuteAsync(
            () =>
            {
                var req = new HttpRequestMessage(HttpMethod.Post, path) { Content = new ByteArrayContent(Encoding.UTF8.GetBytes(xml)) };
                req.Content.Headers.TryAddWithoutValidation("Content-Type", "text/xml; charset=\"utf-8\"");
                return req;
            },
            // Re-uploading the same program file is idempotent, so a dropped upload can be retried.
            path, retry: true, (resp, token) => resp.Content.ReadAsStringAsync(token), ct);
        log.LogInformation("Uploaded program {Id:X4} -> {Body}", decId, Truncate(body, 200));
    }

    /// <summary>Read-only check that the program writer reproduces every stored program exactly.</summary>
    public async Task<List<object>> ProgramRoundTripAsync(CancellationToken ct) =>
        ProgramParser.RoundTrip(await SoapAsync("GetAllD2D", "", ct));

    /// <summary>Network resources as listed by REST (id and name only).</summary>
    public async Task<IReadOnlyList<NetworkResource>> GetNetworkResourcesAsync(CancellationToken ct)
    {
        var xml = await GetXmlAsync("rest/networking/resources", ct);
        return xml.Elements("NetRule")
            .Select(r => new NetworkResource(Text(r, "id") ?? "", Text(r, "name") ?? ""))
            .ToList();
    }

    /// <summary>
    /// Calls a SOAP action on /services and returns the raw response body. Undocumented Get* actions
    /// answer with their payload directly rather than a SOAP envelope. Only Get* actions are retried.
    /// </summary>
    private Task<string> SoapAsync(string action, string innerXml, CancellationToken ct, bool? retry = null)
    {
        return ExecuteAsync(
            () => SoapRequest(action, innerXml),
            $"services#{action}",
            retry: retry ?? action.StartsWith("Get", StringComparison.Ordinal),
            (resp, token) => resp.Content.ReadAsStringAsync(token),
            ct);
    }

    // ---------------------------------------------------------------- plumbing

    /// <summary>Reads are retried once if the ISY drops the connection; commands are never retried.</summary>
    private Task<XElement> GetXmlAsync(string path, CancellationToken ct, bool retry = true) =>
        ExecuteAsync(() => new HttpRequestMessage(HttpMethod.Get, path), path, retry, async (resp, token) =>
        {
            await using var stream = await resp.Content.ReadAsStreamAsync(token);
            try
            {
                return (await XDocument.LoadAsync(stream, LoadOptions.None, token)).Root
                       ?? throw new IsyException($"Empty response from ISY for {path}.");
            }
            catch (System.Xml.XmlException ex)
            {
                throw new IsyException($"ISY returned invalid XML for {path}: {ex.Message}");
            }
        }, ct);

    /// <summary>REST commands answer with &lt;RestResponse succeeded="true|false"&gt;. Not retried: a command may already have run.</summary>
    private async Task RestCommandAsync(string path, CancellationToken ct)
    {
        var xml = await GetXmlAsync(path, ct, retry: false);
        if (xml.Name.LocalName == "RestResponse" && !Bool(xml.Attribute("succeeded")))
            throw new IsyException($"ISY refused the command ({Text(xml, "status") ?? "no status"}).");
    }

    /// <summary>
    /// The ISY994 has only a handful of HTTP sockets and drops connections when several requests
    /// arrive at once, so every call (request and reading the response) goes through this gate.
    /// The event WebSocket holds one socket permanently.
    /// </summary>
    private static readonly SemaphoreSlim Gate = new(2, 2);

    /// <summary>
    /// The ISY drops a new connection opened right after the previous POST's connection closed, so POSTs
    /// (each on its own connection) are serialised with a short gap between them.
    /// </summary>
    private static readonly SemaphoreSlim PostLock = new(1, 1);
    private static DateTime _lastPostFinished = DateTime.MinValue;
    private static readonly TimeSpan PostGap = TimeSpan.FromMilliseconds(400);
    /// <summary>Shorter gap for read-only SOAP calls (retried if dropped), e.g. the 230+ reads of a backup.</summary>
    private static readonly TimeSpan ReadGap = TimeSpan.FromMilliseconds(100);

    private async Task<T> ExecuteAsync<T>(
        Func<HttpRequestMessage> makeRequest,
        string label,
        bool retry,
        Func<HttpResponseMessage, CancellationToken, Task<T>> read,
        CancellationToken ct,
        TimeSpan? postGap = null)
    {
        if (!options.Value.IsConfigured)
            throw new IsyException("The server has no ISY connection configured. Set ISY_URL, ISY_USER and ISY_PASSWORD.", 503);

        for (var attempt = 1; ; attempt++)
        {
            using var probe = makeRequest();
            var isPost = probe.Method != HttpMethod.Get;
            // Every wait happens inside the try, and the finally releases only what was taken: a request
            // cancelled while queued (browser reload) must never leave PostLock held, or every later
            // POST (all SOAP calls) would wait forever.
            var postLocked = false;
            var gateTaken = false;
            try
            {
                if (isPost)
                {
                    await PostLock.WaitAsync(ct);
                    postLocked = true;
                    var wait = _lastPostFinished + (postGap ?? PostGap) - DateTime.UtcNow;
                    if (wait > TimeSpan.Zero) await Task.Delay(wait, ct);
                }
                await Gate.WaitAsync(ct);
                gateTaken = true;

                using var req = makeRequest();
                var client = req.Method == HttpMethod.Get ? http : clients.CreateClient(FreshConnectionClient);
                using var resp = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
                await EnsureSuccessAsync(resp, label, ct);
                return await read(resp, ct);
            }
            catch (HttpRequestException ex) when (retry && attempt < 3)
            {
                log.LogInformation("ISY dropped {Label} ({Message}); retrying", label, ex.Message);
            }
            catch (HttpRequestException ex)
            {
                log.LogWarning(ex, "Request {Label} to the ISY failed", label);
                throw new IsyException($"Cannot reach the ISY at {options.Value.Url}: {ex.Message}", 504);
            }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested)
            {
                throw new IsyException($"The ISY at {options.Value.Url} did not answer in time.", 504);
            }
            finally
            {
                if (gateTaken) Gate.Release();
                if (postLocked)
                {
                    _lastPostFinished = DateTime.UtcNow;
                    PostLock.Release();
                }
            }
            await Task.Delay(500 * attempt * attempt, ct);
        }
    }

    private static async Task EnsureSuccessAsync(HttpResponseMessage resp, string path, CancellationToken ct)
    {
        if (resp.IsSuccessStatusCode) return;
        if (resp.StatusCode == HttpStatusCode.Unauthorized)
            throw new IsyException("The ISY rejected the configured user name or password.");
        if (resp.StatusCode == HttpStatusCode.NotFound)
            throw new IsyException($"The ISY does not recognise {path} (it may not exist on this firmware).", 404);
        var body = await resp.Content.ReadAsStringAsync(ct);
        throw new IsyException($"ISY returned HTTP {(int)resp.StatusCode} for {path}. {Truncate(body, 200)}");
    }

    private static NodeProperty ParseProperty(XElement p)
    {
        var value = (string?)p.Attribute("value") ?? "";
        var formatted = (string?)p.Attribute("formatted");
        return new NodeProperty(
            (string?)p.Attribute("id") ?? "",
            value,
            string.IsNullOrWhiteSpace(formatted) ? value : formatted,
            (string?)p.Attribute("uom"),
            int.TryParse((string?)p.Attribute("prec"), out var prec) ? prec : null);
    }

    /// <summary>ISY clock values are local wall-clock seconds since 1900-01-01.</summary>
    internal static string? IsyTime(string? seconds) =>
        long.TryParse(seconds, out var s) && s > 0
            ? IsyEpoch.AddSeconds(s).ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture)
            : null;

    /// <summary>Variable timestamps look like "20260328 09:04:00".</summary>
    internal static string? ParseVarTimestamp(string? ts) =>
        DateTime.TryParseExact(ts?.Trim(), "yyyyMMdd HH:mm:ss", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d.ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture)
            : null;

    private static string? Text(XElement e, string name) => e.Element(name)?.Value is { Length: > 0 } v ? v : null;
    private static bool Bool(XAttribute? a) => string.Equals((string?)a, "true", StringComparison.OrdinalIgnoreCase);
    private static bool? BoolText(string? s) => s is null ? null : string.Equals(s, "true", StringComparison.OrdinalIgnoreCase);
    private static long Long(XElement? e) => long.TryParse(e?.Value, out var v) ? v : 0;
    private static string? NormalizeSpaces(string? s) => s is null ? null : Whitespace().Replace(s.Trim(), " ");
    private static string Truncate(string s, int n) => s.Length <= n ? s : s[..n] + "…";

    [GeneratedRegex(@"\s+")] private static partial Regex Whitespace();
    [GeneratedRegex("^[0-9A-Fa-f]{1,4}$")] private static partial Regex HexId();
}
