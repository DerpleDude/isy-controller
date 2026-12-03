using System.Net.ServerSentEvents;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Serialization;
using IsyConsole;
using IsyConsole.Isy;
using Microsoft.Extensions.Options;

DotEnv.Load();

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<IsyOptions>(o =>
{
    var cfg = builder.Configuration;
    o.Url = cfg["ISY_URL"] ?? "";
    o.User = cfg["ISY_USER"] ?? "";
    o.Password = cfg["ISY_PASSWORD"] ?? "";
    if (bool.TryParse(cfg["ISY_ALLOW_SELF_SIGNED_CERT"], out var selfSigned)) o.AllowSelfSignedCert = selfSigned;
    if (cfg["ISY_DATA_DIR"] is { Length: > 0 } dataDir) o.DataDirectory = dataDir;
});

builder.Services
    .AddHttpClient<IsyClient>((sp, http) =>
    {
        var o = sp.GetRequiredService<IOptions<IsyOptions>>().Value;
        if (o.IsConfigured)
        {
            http.BaseAddress = o.BaseUri;
            http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Basic", o.BasicAuth);
        }
        http.Timeout = TimeSpan.FromSeconds(60); // the 994 can be slow while it is busy writing to devices
    })
    .ConfigurePrimaryHttpMessageHandler(sp =>
    {
        var o = sp.GetRequiredService<IOptions<IsyOptions>>().Value;
        var handler = new SocketsHttpHandler { MaxConnectionsPerServer = 4 };
        if (o.AllowSelfSignedCert)
            handler.SslOptions.RemoteCertificateValidationCallback = (_, _, _, _) => true;
        return handler;
    });

// POSTs (SOAP, program and file uploads) each get a fresh connection, like the Java console's
// "Connection: close". The ISY drops idle keep-alive sockets, and unlike GETs a POST on a dead pooled
// socket is not retried by .NET ("The response ended prematurely").
builder.Services
    .AddHttpClient(IsyClient.FreshConnectionClient, (sp, http) =>
    {
        var o = sp.GetRequiredService<IOptions<IsyOptions>>().Value;
        if (o.IsConfigured)
        {
            http.BaseAddress = o.BaseUri;
            http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Basic", o.BasicAuth);
        }
        http.DefaultRequestHeaders.ConnectionClose = true;
        http.Timeout = TimeSpan.FromSeconds(300); // program delete and GetAllD2D use the console's long timeout
    })
    .ConfigurePrimaryHttpMessageHandler(sp =>
    {
        var o = sp.GetRequiredService<IOptions<IsyOptions>>().Value;
        var handler = new SocketsHttpHandler { PooledConnectionIdleTimeout = TimeSpan.Zero, MaxConnectionsPerServer = 2 };
        if (o.AllowSelfSignedCert)
            handler.SslOptions.RemoteCertificateValidationCallback = (_, _, _, _) => true;
        return handler;
    });

builder.Services.AddSingleton<IsyEventStream>();
builder.Services.AddSingleton<BackupService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<IsyEventStream>());

builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull);

var app = builder.Build();

// Turn ISY failures into problem+json the UI can show verbatim.
app.Use(async (ctx, next) =>
{
    try
    {
        await next();
    }
    catch (IsyException ex) when (!ctx.Response.HasStarted)
    {
        ctx.Response.StatusCode = ex.StatusCode;
        await ctx.Response.WriteAsJsonAsync(new { title = ex.Message, status = ex.StatusCode },
            (JsonSerializerOptions?)null, "application/problem+json");
    }
});

app.UseDefaultFiles();
app.UseStaticFiles();

var api = app.MapGroup("/api");

var assembly = typeof(IsyClient).Assembly;
var appVersion = assembly.GetCustomAttributes(typeof(System.Reflection.AssemblyInformationalVersionAttribute), false)
    .OfType<System.Reflection.AssemblyInformationalVersionAttribute>().FirstOrDefault()?.InformationalVersion ?? "dev";
var buildTime = assembly.GetCustomAttributes(typeof(System.Reflection.AssemblyMetadataAttribute), false)
    .OfType<System.Reflection.AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == "BuildTime")?.Value;

api.MapGet("/health", (IOptions<IsyOptions> o, IsyEventStream events) => new
{
    version = appVersion,
    buildTime,
    configured = o.Value.IsConfigured,
    isyUrl = o.Value.Url,
    eventsConnected = events.Connected,
});

// ---- devices & scenes
api.MapGet("/nodes", (IsyClient isy, CancellationToken ct) => isy.GetNodesAsync(ct));

api.MapPost("/nodes/{address}/{command}", async (string address, string command, int? value, IsyClient isy, CancellationToken ct) =>
{
    await isy.SendNodeCommandAsync(address, command, value, ct);
    return Results.NoContent();
});

api.MapPut("/nodes/{address}/settings/{setting}", async (string address, string setting, SettingUpdate body, IsyClient isy, CancellationToken ct) =>
{
    await isy.SetNodeSettingAsync(address, setting, body.Value, ct);
    return Results.NoContent();
});

// ---- scenes
api.MapGet("/scenes/{scene}/links", (string scene, IsyClient isy, CancellationToken ct) => isy.GetSceneLinksAsync(scene, ct));

api.MapPut("/scenes/{scene}/controllers/{controller}/responders/{responder}",
    async (string scene, string controller, string responder, Dictionary<string, int> values, IsyClient isy, CancellationToken ct) =>
    {
        await isy.UpdateSceneResponderAsync(scene, controller, responder, values, ct);
        return Results.NoContent();
    });

api.MapPost("/scenes", async (NameAndFolder body, IsyClient isy, CancellationToken ct) =>
    new { address = await isy.CreateSceneAsync(body.Name, body.Folder, ct) });

api.MapPut("/scenes/{scene}/name", async (string scene, NameAndFolder body, IsyClient isy, CancellationToken ct) =>
{
    await isy.RenameSceneAsync(scene, body.Name, ct);
    return Results.NoContent();
});

api.MapDelete("/scenes/{scene}", async (string scene, IsyClient isy, CancellationToken ct) =>
{
    await isy.DeleteSceneAsync(scene, ct);
    return Results.NoContent();
});

api.MapPut("/scenes/{scene}/members/{node}", async (string scene, string node, MemberRole body, IsyClient isy, CancellationToken ct) =>
{
    await isy.AddToSceneAsync(scene, node, body.Controller, ct);
    return Results.NoContent();
});

api.MapDelete("/scenes/{scene}/members/{node}", async (string scene, string node, IsyClient isy, CancellationToken ct) =>
{
    await isy.RemoveFromSceneAsync(scene, node, ct);
    return Results.NoContent();
});

api.MapPut("/nodes/{address}/name", async (string address, NameAndFolder body, IsyClient isy, CancellationToken ct) =>
{
    await isy.RenameNodeAsync(address, body.Name, ct);
    return Results.NoContent();
});

// type: node | scene; folder empty = top level
api.MapPut("/{type:regex(^(nodes|scenes)$)}/{address}/folder", async (string type, string address, FolderMove body, IsyClient isy, CancellationToken ct) =>
{
    await isy.SetParentAsync(address, type == "nodes" ? 1 : 2, body.Folder, ct);
    return Results.NoContent();
});

// ---- adding devices
api.MapPost("/devices", async (AddDevice body, IsyClient isy, CancellationToken ct) =>
    new { address = await isy.AddDeviceAsync(body.Address, body.Name, body.Option ?? 1, ct) });

api.MapPost("/linking/start", async (LinkingOption body, IsyClient isy, CancellationToken ct) =>
{
    await isy.StartLinkingAsync(body.Option ?? 1, ct);
    return Results.NoContent();
});

api.MapPost("/linking/stop", async (LinkingOption body, IsyClient isy, CancellationToken ct) =>
{
    await isy.StopLinkingAsync(body.Option ?? 1, ct);
    return Results.NoContent();
});

// ---- programs
api.MapGet("/programs", (IsyClient isy, CancellationToken ct) => isy.GetProgramsAsync(ct));

api.MapGet("/programs/definitions", (IsyClient isy, CancellationToken ct) => isy.GetProgramDefinitionsAsync(ct));

api.MapPost("/programs", async (ProgramSave body, IsyClient isy, CancellationToken ct) =>
    await isy.SaveProgramAsync(body.Program, null, body.Key, body.Enabled ?? true, body.RunAtStartup ?? false, ct));

api.MapPut("/programs/{id}", async (string id, ProgramSave body, IsyClient isy, CancellationToken ct) =>
    await isy.SaveProgramAsync(body.Program, id, body.Key, body.Enabled ?? true, body.RunAtStartup ?? false, ct));

api.MapDelete("/programs/{id}", async (string id, string key, IsyClient isy, CancellationToken ct) =>
    new { key = await isy.DeleteProgramsAsync([id], key, ct) });

// Shows the exact XML a save would upload, without touching the controller.
api.MapPost("/programs/preview", (System.Text.Json.Nodes.JsonObject program) =>
{
    try
    {
        if (string.IsNullOrEmpty(program["id"]?.GetValue<string>())) program["id"] = "0000";
        return Results.Text(ProgramWriter.Write(program), "text/xml");
    }
    catch (FormatException ex)
    {
        return Results.Problem(ex.Message, statusCode: 400);
    }
});

api.MapGet("/programs/selftest", (IsyClient isy, CancellationToken ct) => isy.ProgramRoundTripAsync(ct));

api.MapGet("/network-resources", (IsyClient isy, CancellationToken ct) => isy.GetNetworkResourcesAsync(ct));

api.MapPost("/programs/{id}/{command}", async (string id, string command, IsyClient isy, CancellationToken ct) =>
{
    await isy.SendProgramCommandAsync(id, command, ct);
    return Results.NoContent();
});

// ---- variables
api.MapGet("/variables", (IsyClient isy, CancellationToken ct) => isy.GetVariablesAsync(ct));

api.MapPut("/variables/{type:int}/{id:int}", async (int type, int id, VariableUpdate body, IsyClient isy, CancellationToken ct) =>
{
    if (body.Value is null && body.Init is null)
        return Results.Problem("Send value, init, or both.", statusCode: 400);
    if (body.Value is { } v) await isy.SetVariableAsync(type, id, v, init: false, ct);
    if (body.Init is { } i) await isy.SetVariableAsync(type, id, i, init: true, ct);
    return Results.NoContent();
});

// ---- system
api.MapGet("/system", (IsyClient isy, CancellationToken ct) => isy.GetSystemInfoAsync(ct));

api.MapPost("/system/query-all", async (IsyClient isy, CancellationToken ct) =>
{
    await isy.QueryAllAsync(ct);
    return Results.NoContent();
});

api.MapPost("/system/reboot", async (IsyClient isy, CancellationToken ct) =>
{
    await isy.RebootAsync(ct);
    return Results.Accepted();
});

// ---- backup & restore (whole controller, Java-console compatible archives)
api.MapGet("/backups", (BackupService b) => new { backups = b.List(), job = b.Current });

api.MapGet("/backups/job", (BackupService b) => b.Current is { } j ? Results.Ok(j) : Results.NoContent());

api.MapPost("/backups", (BackupService b) => b.StartBackup());

api.MapGet("/backups/{name}/download", (string name, BackupService b) =>
    Results.File(b.PathFor(name), "application/zip", name));

api.MapDelete("/backups/{name}", (string name, BackupService b) =>
{
    b.Delete(name);
    return Results.NoContent();
});

// Raw zip in the body (no multipart): the browser sends the file as-is with its name in a header.
api.MapPost("/backups/upload", async (HttpRequest req, BackupService b, CancellationToken ct) =>
    await b.SaveUploadAsync(req.Body, req.Headers["X-File-Name"].FirstOrDefault(), ct));

api.MapPost("/backups/{name}/restore", async (string name, RestoreRequest body, BackupService b, IsyClient isy, CancellationToken ct) =>
{
    var system = await isy.GetSystemInfoAsync(ct);
    return b.StartRestore(name, body.Confirm, system.Name ?? "", system.Uuid ?? "");
});

// ---- live events (Server-Sent Events)
var eventJson = new JsonSerializerOptions(JsonSerializerDefaults.Web)
{
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
};
api.MapGet("/events", (IsyEventStream events, CancellationToken ct) =>
    TypedResults.ServerSentEvents(Stream(events, eventJson, ct)));

app.MapFallbackToFile("index.html");

app.Run();

static async IAsyncEnumerable<SseItem<string>> Stream(
    IsyEventStream events, JsonSerializerOptions json,
    [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken ct)
{
    await foreach (var e in events.SubscribeAsync(ct))
        yield return new SseItem<string>(JsonSerializer.Serialize(e, json), "isy");
}

public sealed record VariableUpdate(long? Value, long? Init);

public sealed record SettingUpdate(int Value);

public sealed record NameAndFolder(string Name, string? Folder);

public sealed record MemberRole(bool Controller);

public sealed record FolderMove(string? Folder);

public sealed record AddDevice(string Address, string? Name, int? Option);

public sealed record LinkingOption(int? Option);

public sealed record RestoreRequest(string Confirm);

public sealed record ProgramSave(string Key, System.Text.Json.Nodes.JsonObject Program, bool? Enabled, bool? RunAtStartup);
