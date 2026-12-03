namespace IsyConsole.Isy;

public sealed record NodeProperty(string Id, string Value, string Formatted, string? Uom, int? Prec);

public sealed record IsyFolder(string Address, string Name, string? Parent);

/// <summary>dimmer | relay | readonly — drives which controls the UI offers.</summary>
public sealed record IsyNode(
    string Address,
    string Name,
    string? Parent,
    string? NodeDefId,
    string? Type,
    string Kind,
    bool Enabled,
    bool Error,
    string? PrimaryNode,
    IReadOnlyDictionary<string, NodeProperty> Properties,
    IReadOnlyList<string> Settings);

public sealed record SceneMember(string Address, bool IsController);

public sealed record IsyScene(string Address, string Name, string? Parent, IReadOnlyList<SceneMember> Members);

public sealed record LinkParam(string Id, string Value, string Uom);

public sealed record SceneLink(string Node, string LinkDef, bool Native, IReadOnlyList<LinkParam> Params);

public sealed record SceneController(string Controller, IReadOnlyList<SceneLink> Responders);

public sealed record NodesResponse(
    IReadOnlyList<IsyFolder> Folders,
    IReadOnlyList<IsyNode> Nodes,
    IReadOnlyList<IsyScene> Scenes);

public sealed record IsyProgram(
    string Id,
    string? ParentId,
    string Name,
    bool IsFolder,
    bool Status,
    bool Enabled,
    bool RunAtStartup,
    string? Running,
    string? LastRunTime,
    string? LastFinishTime,
    string? NextScheduledRunTime);

public sealed record IsyVariable(int Type, int Id, string Name, long Value, long Init, int Prec, string? LastChanged);

public sealed record ProgramDefinitions(
    string? Key,
    IReadOnlyList<System.Text.Json.Nodes.JsonObject> Programs,
    IReadOnlyList<string> ParseErrors);

public sealed record NetworkResource(string Id, string Name);

public sealed record Feature(string Id, string Description, bool Installed);

public sealed record SystemInfo(
    string? Name,
    string? Uuid,
    string? Product,
    string? Platform,
    string? Firmware,
    string? BuildTimestamp,
    string? Security,
    string? LocalTime,
    int? TimeZoneOffsetSeconds,
    bool? Dst,
    string? Sunrise,
    string? Sunset,
    string? Latitude,
    string? Longitude,
    string? IpAddress,
    bool? Dhcp,
    string? HttpPort,
    string? HttpsPort,
    string? NtpHost,
    bool? NtpEnabled,
    bool? QueryOnInit,
    IReadOnlyList<Feature> Features);

public sealed class IsyException(string message, int statusCode = 502) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}
