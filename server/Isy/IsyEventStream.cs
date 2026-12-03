using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Runtime.CompilerServices;
using System.Text;
using System.Threading.Channels;
using System.Xml.Linq;
using Microsoft.Extensions.Options;

namespace IsyConsole.Isy;

/// <summary>
/// One event pushed to browsers. Kind is one of:
/// connection, heartbeat, property, nodeError, structure, program, variable, systemStatus.
/// Only the fields relevant to the kind are set.
/// </summary>
public sealed record IsyEvent(string Kind)
{
    public bool? Connected { get; init; }
    public string? Node { get; init; }
    public string? Property { get; init; }
    public string? Value { get; init; }
    public string? Formatted { get; init; }
    public string? Uom { get; init; }
    public bool? Error { get; init; }
    public string? Action { get; init; }
    public string? ProgramId { get; init; }
    public int? VarType { get; init; }
    public int? VarId { get; init; }
    public long? VarValue { get; init; }
    public long? VarInit { get; init; }
    public string? VarTimestamp { get; init; }
    public string? Status { get; init; }
    public string? LinkerState { get; init; }
    public string? LinkerError { get; init; }
    public string? DeviceType { get; init; }
    public string? Name { get; init; }
}

/// <summary>
/// Holds a single subscription WebSocket to the ISY (the controller allows only a few) and
/// fans its events out to every connected browser.
/// </summary>
public sealed class IsyEventStream(IOptions<IsyOptions> options, ILogger<IsyEventStream> log) : BackgroundService
{
    private readonly ConcurrentDictionary<Guid, Channel<IsyEvent>> _subscribers = new();
    private volatile bool _connected;
    private volatile string _systemStatus = "idle";

    public bool Connected => _connected;

    public async IAsyncEnumerable<IsyEvent> SubscribeAsync([EnumeratorCancellation] CancellationToken ct)
    {
        var id = Guid.NewGuid();
        var channel = Channel.CreateBounded<IsyEvent>(new BoundedChannelOptions(1000)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleReader = true,
        });
        _subscribers[id] = channel;
        try
        {
            yield return new IsyEvent("connection") { Connected = _connected };
            yield return new IsyEvent("systemStatus") { Status = _systemStatus };
            await foreach (var e in channel.Reader.ReadAllAsync(ct))
                yield return e;
        }
        finally
        {
            _subscribers.TryRemove(id, out _);
        }
    }

    private void Publish(IsyEvent e)
    {
        foreach (var ch in _subscribers.Values) ch.Writer.TryWrite(e);
    }

    private void SetConnected(bool connected)
    {
        if (_connected == connected) return;
        _connected = connected;
        Publish(new IsyEvent("connection") { Connected = connected });
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var opts = options.Value;
        if (!opts.IsConfigured)
        {
            log.LogError("ISY_URL, ISY_USER and ISY_PASSWORD must be set; live events are disabled.");
            return;
        }

        var delay = TimeSpan.FromSeconds(2);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunOnceAsync(opts, stoppingToken);
                delay = TimeSpan.FromSeconds(2);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                log.LogWarning("ISY event stream dropped: {Message}. Reconnecting in {Delay}s.", ex.Message, delay.TotalSeconds);
            }

            SetConnected(false);
            try { await Task.Delay(delay, stoppingToken); } catch (OperationCanceledException) { break; }
            delay = TimeSpan.FromSeconds(Math.Min(delay.TotalSeconds * 2, 60));
        }
    }

    private async Task RunOnceAsync(IsyOptions opts, CancellationToken ct)
    {
        using var ws = new ClientWebSocket();
        ws.Options.AddSubProtocol("ISYSUB");
        ws.Options.SetRequestHeader("Authorization", "Basic " + opts.BasicAuth);
        ws.Options.SetRequestHeader("Origin", "com.universal-devices.websockets.isy");
        ws.Options.KeepAliveInterval = TimeSpan.FromSeconds(30);
        if (opts.AllowSelfSignedCert)
            ws.Options.RemoteCertificateValidationCallback = (_, _, _, _) => true;

        var uri = new UriBuilder(new Uri(opts.BaseUri, "rest/subscribe"))
        {
            Scheme = opts.BaseUri.Scheme == "https" ? "wss" : "ws",
        }.Uri;

        // The ISY sends a heartbeat (_0) every couple of minutes; treat a long silence as a dead link.
        using var connectCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        connectCts.CancelAfter(TimeSpan.FromSeconds(15));
        await ws.ConnectAsync(uri, connectCts.Token);
        log.LogInformation("Subscribed to ISY events at {Uri}", uri);
        SetConnected(true);

        var buffer = new byte[16 * 1024];
        var message = new MemoryStream();
        while (ws.State == WebSocketState.Open)
        {
            using var idle = CancellationTokenSource.CreateLinkedTokenSource(ct);
            idle.CancelAfter(TimeSpan.FromMinutes(6));
            WebSocketReceiveResult result;
            try
            {
                result = await ws.ReceiveAsync(buffer, idle.Token);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                throw new TimeoutException("no events or heartbeats from the ISY for 6 minutes");
            }

            if (result.MessageType == WebSocketMessageType.Close)
                throw new WebSocketException("the ISY closed the subscription");

            message.Write(buffer, 0, result.Count);
            if (!result.EndOfMessage) continue;

            var text = Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length);
            message.SetLength(0);
            try
            {
                if (Parse(text) is { } e) Publish(e);
            }
            catch (Exception ex)
            {
                log.LogDebug(ex, "Ignoring unparseable ISY event: {Text}", text);
            }
        }
    }

    /// <summary>Translates one ISY &lt;Event&gt; into an <see cref="IsyEvent"/>, or null if the UI doesn't care.</summary>
    internal IsyEvent? Parse(string xml)
    {
        var root = XElement.Parse(xml);
        if (root.Name.LocalName != "Event") return null;

        var control = root.Element("control")?.Value ?? "";
        var actionEl = root.Element("action");
        var action = actionEl?.Value ?? "";
        var node = root.Element("node")?.Value is { Length: > 0 } n ? n : null;
        var info = root.Element("eventInfo");

        if (!control.StartsWith('_'))
        {
            if (node is null) return null;
            return new IsyEvent("property")
            {
                Node = node,
                Property = control,
                Value = action,
                Formatted = root.Element("fmtAct")?.Value is { Length: > 0 } f ? f : action,
                Uom = (string?)actionEl?.Attribute("uom"),
            };
        }

        switch (control)
        {
            case "_0":
                return new IsyEvent("heartbeat");

            // 0 = a program's status changed, 1 = re-read all status, 2 = program definitions changed (new key)
            case "_1" when action is "0" or "1":
                return new IsyEvent("program") { ProgramId = info?.Element("id")?.Value };

            case "_1" when action == "2":
                return new IsyEvent("programsChanged");

            case "_1" when action is "6" or "7":
                var v = info?.Element("var");
                if (v is null) return null;
                return new IsyEvent("variable")
                {
                    VarType = (int?)v.Attribute("type"),
                    VarId = (int?)v.Attribute("id"),
                    VarValue = long.TryParse(v.Element("val")?.Value, out var val) ? val : null,
                    VarInit = long.TryParse(v.Element("init")?.Value, out var init) ? init : null,
                    VarTimestamp = IsyClient.ParseVarTimestamp(v.Element("ts")?.Value),
                };

            case "_3" when action is "NE" or "CE":
                return new IsyEvent("nodeError") { Node = node, Error = action == "NE" };

            case "_3":
                // node/scene/folder added, removed, renamed, moved, enabled... the UI reloads the tree.
                return new IsyEvent("structure") { Action = action, Node = node };

            // Device linker (udievnts.xsd DeviceLinkerEventInfo): 1 = status of one device, 2 = linking finished
            case "_20" when action == "1":
                return new IsyEvent("linker")
                {
                    Node = info?.Element("addr")?.Value,
                    LinkerState = info?.Element("state")?.Value,
                    LinkerError = info?.Element("err")?.Value,
                    DeviceType = info?.Element("type")?.Value,
                    Name = info?.Element("name")?.Value,
                };

            case "_20" when action == "2":
                return new IsyEvent("linkerFinished");

            case "_5":
                _systemStatus = action switch { "1" => "busy", "3" => "safeMode", _ => "idle" };
                return new IsyEvent("systemStatus") { Status = _systemStatus };

            default:
                return null;
        }
    }
}
