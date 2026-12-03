using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;

namespace IsyConsole.Isy;

/// <summary>
/// The inverse of <see cref="ProgramParser"/>: JSON program → the &lt;d2d&gt;&lt;trigger&gt; XML the controller stores.
/// Output follows the Java console's writers element for element (UDTrigger.toXml, UDTriggerSchedule,
/// UDTriggerDate, UDTriggerTimeOffset, ...; see docs/isy-api/console-protocol.md §1.3).
/// Any condition or action that still carries its original "xml" (i.e. the user didn't edit it) is
/// written back verbatim.
/// </summary>
public static class ProgramWriter
{
    public static string Write(JsonObject p)
    {
        var sb = new StringBuilder("<d2d><trigger>");
        sb.Append("<id>").Append(DecId(p, "id")).Append("</id>");
        sb.Append("<name>").Append(Escape(Str(p, "name"))).Append("</name>");
        var parent = Str(p, "parentId");
        sb.Append("<parent>").Append(string.IsNullOrEmpty(parent) ? 0 : FromHex(parent)).Append("</parent>");
        if (p["isFolder"]?.GetValue<bool>() == true) sb.Append("<folder />");

        sb.Append("<if>");
        WriteConditions(sb, p["if"] as JsonArray);
        sb.Append("</if><then>");
        WriteActions(sb, p["then"] as JsonArray);
        sb.Append("</then><else>");
        WriteActions(sb, p["else"] as JsonArray);
        sb.Append("</else>");
        sb.Append("<comment>").Append(EscapeComment(Str(p, "comment"))).Append("</comment>");
        sb.Append("</trigger></d2d>");
        return sb.ToString();
    }

    // ---------------------------------------------------------------- conditions

    private static void WriteConditions(StringBuilder sb, JsonArray? list)
    {
        foreach (var node in list ?? [])
        {
            var c = node!.AsObject();
            sb.Append(Str(c, "conj") == "or" ? "<or />" : "<and />");
            var type = Str(c, "type");

            if (type == "paren")
            {
                sb.Append("<paren>");
                WriteConditions(sb, c["children"] as JsonArray);
                sb.Append("</paren>");
                continue;
            }
            if (Str(c, "xml") is { Length: > 0 } original)
            {
                sb.Append(original);
                continue;
            }

            switch (type)
            {
                case "status":
                    sb.Append($"<status id=\"{Attr(Str(c, "prop"))}\" node=\"{Attr(Str(c, "node"))}\" op=\"{Attr(Str(c, "op"))}\">");
                    WriteVal(sb, c["value"] as JsonObject, withUom: true);
                    sb.Append("</status>");
                    break;

                case "control":
                    sb.Append($"<control op=\"{Attr(Str(c, "op"))}\" node=\"{Attr(Str(c, "node"))}\" id=\"{Attr(Str(c, "cmd"))}\"");
                    if (c["value"] is JsonObject cv)
                    {
                        sb.Append("><p id=\"\">");
                        WriteVal(sb, cv, withUom: true);
                        sb.Append("</p></control>");
                    }
                    else sb.Append(" />");
                    break;

                case "var":
                    WriteVar(sb, c);
                    break;

                case "program":
                    sb.Append("<triggerref><refid>").Append(FromHex(Str(c, "refId"))).Append("</refid>")
                      .Append(Str(c, "state") == "false" ? "<false />" : "<true />").Append("</triggerref>");
                    break;

                case "schedule":
                    WriteSchedule(sb, c);
                    break;

                default:
                    throw new FormatException($"Cannot write condition of type '{type}'.");
            }
        }
    }

    private static readonly string[] DayOrder = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"];

    private static void WriteSchedule(StringBuilder sb, JsonObject s)
    {
        sb.Append("<schedule>");
        if (s["days"] is JsonArray days && days.Count is > 0 and < 7)
        {
            var set = days.Select(d => d!.GetValue<string>()).ToHashSet();
            sb.Append("<daysofweek>");
            foreach (var d in DayOrder.Where(set.Contains)) sb.Append('<').Append(d).Append(" />");
            sb.Append("</daysofweek>");
        }
        if (s["at"] is JsonObject at)
        {
            sb.Append("<at>"); WriteTime(sb, at); sb.Append("</at>");
        }
        else
        {
            sb.Append("<from>"); WriteTime(sb, s["from"] as JsonObject ?? throw new FormatException("schedule needs at or from")); sb.Append("</from>");
            if (s["to"] is JsonObject to)
            {
                sb.Append("<to>"); WriteTime(sb, to); sb.Append("</to>");
            }
            else if (s["for"] is JsonNode dur)
            {
                sb.Append("<for>"); WriteDuration(sb, dur.GetValue<int>()); sb.Append("</for>");
            }
        }
        sb.Append("</schedule>");
    }

    private static void WriteTime(StringBuilder sb, JsonObject t)
    {
        var secs = t["seconds"]?.GetValue<int>() ?? 0;
        switch (Str(t, "kind"))
        {
            case "time":
                sb.Append("<time>").Append(secs).Append("</time>");
                if (t["dayOffset"]?.GetValue<int>() is int day and not 0) sb.Append("<day>").Append(day).Append("</day>");
                break;
            case "sunrise":
                sb.Append("<sunrise>").Append(secs).Append("</sunrise>");
                break;
            case "sunset":
                sb.Append("<sunset>").Append(secs).Append("</sunset>");
                break;
            case "lastRun":
                sb.Append("<lastruntime><refid>").Append(FromHex(Str(t, "refId"))).Append("</refid><seconds>").Append(secs).Append("</seconds>");
                if (t["daily"]?.GetValue<bool>() == true) sb.Append("<daily />");
                sb.Append("</lastruntime>");
                break;
            case "raw":
                sb.Append(Str(t, "xml"));
                break;
            default:
                throw new FormatException($"Unknown time kind '{Str(t, "kind")}'.");
        }
    }

    // ---------------------------------------------------------------- actions

    private static void WriteActions(StringBuilder sb, JsonArray? list)
    {
        foreach (var node in list ?? [])
        {
            var a = node!.AsObject();
            if (Str(a, "xml") is { Length: > 0 } original)
            {
                sb.Append(original);
                continue;
            }

            var type = Str(a, "type");
            switch (type)
            {
                case "cmd":
                    sb.Append($"<cmd id=\"{Attr(Str(a, "cmd"))}\" node=\"{Attr(Str(a, "node"))}\">");
                    if (a["value"] is JsonObject v)
                    {
                        sb.Append("<p id=\"\">");
                        WriteVal(sb, v, withUom: true);
                        sb.Append("</p>");
                    }
                    sb.Append("</cmd>");
                    break;

                case "wait":
                    sb.Append("<wait>");
                    WriteDuration(sb, a["seconds"]?.GetValue<int>() ?? 0);
                    if (a["random"]?.GetValue<bool>() == true) sb.Append("<random />");
                    sb.Append("</wait>");
                    break;

                case "repeat" when a["times"] is JsonNode times:
                    sb.Append("<repeat><for><times>").Append(times.GetValue<int>()).Append("</times>");
                    if (a["random"]?.GetValue<bool>() == true) sb.Append("<random />");
                    sb.Append("</for></repeat>");
                    break;

                case "repeat":
                    sb.Append("<repeat><every>");
                    WriteDuration(sb, a["every"]?.GetValue<int>() ?? 0);
                    sb.Append("</every></repeat>");
                    break;

                case "var":
                    WriteVar(sb, a);
                    break;

                case "program":
                    var tag = Str(a, "action");
                    if (tag is not ("runif" or "runthen" or "runelse" or "stop" or "enable" or "disable" or "rebootrun" or "rebootnotrun"))
                        throw new FormatException($"Unknown program action '{tag}'.");
                    sb.Append('<').Append(tag).Append('>').Append(FromHex(Str(a, "refId"))).Append("</").Append(tag).Append('>');
                    break;

                case "net":
                    sb.Append("<net><cmd>").Append(Str(a, "kind") == "wol" ? "5" : Str(a, "cmd") is { Length: > 0 } c ? Escape(c) : "6")
                      .Append("</cmd><parm>").Append(Escape(Str(a, "resourceId"))).Append("</parm></net>");
                    break;

                case "notify":
                    sb.Append($"<notify content=\"{Attr(Str(a, "content"))}\">").Append(Escape(Str(a, "group"))).Append("</notify>");
                    break;

                default:
                    throw new FormatException($"Cannot write action of type '{type}'.");
            }
        }
    }

    // ---------------------------------------------------------------- shared

    private static void WriteVar(StringBuilder sb, JsonObject v)
    {
        sb.Append($"<var id=\"{v["varId"]}\" type=\"{v["varType"]}\"><op>{Escape(Str(v, "op"))}</op>");
        if (v["rhsVar"] is JsonObject rhs) sb.Append($"<var id=\"{rhs["varId"]}\" type=\"{rhs["varType"]}\" />");
        else WriteVal(sb, v["value"] as JsonObject, withUom: false);
        sb.Append("</var>");
    }

    private static void WriteVal(StringBuilder sb, JsonObject? v, bool withUom)
    {
        if (v is null) throw new FormatException("A value is required.");
        sb.Append("<val");
        if (withUom && Str(v, "uom") is { Length: > 0 } uom) sb.Append($" uom=\"{Attr(uom)}\"");
        sb.Append($" prec=\"{v["prec"]?.GetValue<int>() ?? 0}\">").Append(Escape(Str(v, "value"))).Append("</val>");
    }

    /// <summary>UDTriggerTimeOffset: hours, minutes, seconds, each only when non-zero.</summary>
    private static void WriteDuration(StringBuilder sb, int total)
    {
        if (total < 0) throw new FormatException("Durations cannot be negative.");
        int h = total / 3600, m = total % 3600 / 60, s = total % 60;
        if (h > 0) sb.Append("<hours>").Append(h).Append("</hours>");
        if (m > 0) sb.Append("<minutes>").Append(m).Append("</minutes>");
        if (s > 0 || total == 0) sb.Append("<seconds>").Append(s).Append("</seconds>");
    }

    private static string Str(JsonObject o, string key) => o[key]?.GetValue<string>() ?? "";

    private static int DecId(JsonObject p, string key) => FromHex(Str(p, key));

    public static int FromHex(string hex) =>
        int.TryParse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var v) ? v : throw new FormatException($"Bad program id '{hex}'.");

    // Minimal escaping, as the controller's own output: an apostrophe in a name stays an apostrophe.
    private static string Escape(string s) => s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");
    private static string Attr(string s) => Escape(s).Replace("\"", "&quot;");

    /// <summary>UDUtil.encodeXmlText, used by the console for comments.</summary>
    private static string EscapeComment(string s) =>
        s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;").Replace("\n", "&#x0A;");
}
