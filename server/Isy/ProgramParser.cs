using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace IsyConsole.Isy;

/// <summary>
/// Turns the controller's program ("D2D trigger") XML into a JSON tree the UI can render and,
/// later, edit. Format notes: docs/isy-api/console-protocol.md §1.3.
/// Ids inside program XML are decimal; everywhere else (REST, URLs) they are 4-digit hex.
/// Anything not understood is kept as { type: "raw", xml } so nothing is silently dropped.
/// </summary>
public static partial class ProgramParser
{
    public static (string? Key, List<JsonObject> Programs, List<string> Errors) ParseAll(string body)
    {
        var key = KeyRegex().Match(body) is { Success: true } m ? m.Groups[1].Value : null;
        var programs = new List<JsonObject>();
        var errors = new List<string>();
        foreach (Match block in D2DRegex().Matches(body))
        {
            try
            {
                programs.Add(ParseProgram(ParseLenient(block.Value)));
            }
            catch (Exception ex)
            {
                errors.Add($"{ex.Message}: {Truncate(block.Value, 120)}");
            }
        }
        return (key, programs, errors);
    }

    /// <summary>The console writes program names unescaped, so a bare '&amp;' can appear; repair that before parsing.</summary>
    private static XElement ParseLenient(string xml)
    {
        try
        {
            return XElement.Parse(xml);
        }
        catch (System.Xml.XmlException)
        {
            return XElement.Parse(BareAmpersand().Replace(xml, "&amp;"));
        }
    }

    public static JsonObject ParseProgram(XElement d2d)
    {
        var t = d2d.Name.LocalName == "trigger" ? d2d : d2d.Element("trigger") ?? throw new FormatException("no <trigger>");
        var id = int.Parse(t.Element("id")?.Value ?? throw new FormatException("no <id>"));
        var parent = int.TryParse(t.Element("parent")?.Value, out var p) ? p : 0;

        return new JsonObject
        {
            ["id"] = Hex(id),
            ["decId"] = id,
            ["name"] = t.Element("name")?.Value ?? "",
            ["parentId"] = parent == 0 ? null : Hex(parent),
            ["isFolder"] = t.Element("folder") is not null,
            ["if"] = ParseConditions(t.Element("if")),
            ["then"] = ParseActions(t.Element("then")),
            ["else"] = ParseActions(t.Element("else")),
            ["comment"] = t.Element("comment")?.Value ?? "",
        };
    }

    public static string Hex(int id) => id.ToString("X4");

    /// <summary>
    /// Parses every program and writes it back two ways: keeping each item's original XML, and fully
    /// regenerated. Both must reproduce the controller's stored bytes. Used by /api/programs/selftest.
    /// </summary>
    public static List<object> RoundTrip(string body)
    {
        var report = new List<object>();
        foreach (Match block in D2DRegex().Matches(body))
        {
            var original = block.Value;
            string name = "?";
            try
            {
                var json = ParseProgram(ParseLenient(original));
                name = json["name"]!.GetValue<string>();
                var preserved = ProgramWriter.Write(json);
                StripOriginals(json);
                var regenerated = ProgramWriter.Write(json);
                report.Add(new
                {
                    name,
                    preservedMatches = preserved == original,
                    regeneratedMatches = regenerated == original,
                    diff = regenerated == original ? null : FirstDiff(original, regenerated),
                });
            }
            catch (Exception ex)
            {
                report.Add(new { name, error = ex.Message });
            }
        }
        return report;
    }

    private static void StripOriginals(JsonNode? node)
    {
        if (node is JsonObject o)
        {
            if (o["type"]?.GetValue<string>() != "raw") o.Remove("xml");
            foreach (var (_, v) in o.ToList()) StripOriginals(v);
        }
        else if (node is JsonArray a)
            foreach (var v in a) StripOriginals(v);
    }

    private static string FirstDiff(string a, string b)
    {
        var i = 0;
        while (i < a.Length && i < b.Length && a[i] == b[i]) i++;
        var from = Math.Max(0, i - 40);
        return $"at {i}: stored …{a[from..Math.Min(a.Length, i + 60)]}… | written …{b[from..Math.Min(b.Length, i + 60)]}…";
    }

    // ---------------------------------------------------------------- conditions

    private static JsonArray ParseConditions(XElement? list)
    {
        var result = new JsonArray();
        var conj = "and";
        foreach (var c in list?.Elements() ?? [])
        {
            switch (c.Name.LocalName)
            {
                case "and": conj = "and"; continue;
                case "or": conj = "or"; continue;
            }
            var cond = ParseCondition(c);
            cond["conj"] = conj;
            if (c.Name.LocalName != "paren") cond["xml"] ??= Xml(c);
            result.Add(cond);
            conj = "and";
        }
        return result;
    }

    private static JsonObject ParseCondition(XElement c) => c.Name.LocalName switch
    {
        "paren" => new JsonObject { ["type"] = "paren", ["children"] = ParseConditions(c) },
        "status" => new JsonObject
        {
            ["type"] = "status",
            ["node"] = Attr(c, "node"),
            ["prop"] = Attr(c, "id"),
            ["op"] = Attr(c, "op"),
            ["value"] = ParseValue(c.Element("val")),
        },
        "control" => new JsonObject
        {
            ["type"] = "control",
            ["node"] = Attr(c, "node"),
            ["cmd"] = Attr(c, "id"),
            ["op"] = Attr(c, "op"),
            ["value"] = ParseValue(c.Element("p")?.Element("val")),
        },
        "schedule" => ParseSchedule(c),
        "var" => ParseVariable(c, "condition"),
        "triggerref" => new JsonObject
        {
            ["type"] = "program",
            ["refId"] = Hex(int.Parse(c.Element("refid")?.Value ?? "0")),
            ["state"] = c.Element("true") is not null ? "true" : c.Element("false") is not null ? "false" : null,
        },
        _ => Raw(c),
    };

    private static JsonObject ParseSchedule(XElement s)
    {
        var o = new JsonObject { ["type"] = "schedule" };
        if (s.Element("daysofweek") is { } days)
            o["days"] = new JsonArray(days.Elements().Select(d => (JsonNode)d.Name.LocalName).ToArray());
        if (s.Element("at") is { } at) o["at"] = ParseTime(at);
        if (s.Element("from") is { } from) o["from"] = ParseTime(from);
        if (s.Element("to") is { } to) o["to"] = ParseTime(to);
        if (s.Element("for") is { } dur) o["for"] = DurationSeconds(dur);
        var known = new HashSet<string> { "daysofweek", "at", "from", "to", "for" };
        if (s.Elements().Any(e => !known.Contains(e.Name.LocalName))) o["raw"] = s.ToString(SaveOptions.DisableFormatting);
        return o;
    }

    /// <summary>
    /// A point in time inside &lt;at&gt;, &lt;from&gt; or &lt;to&gt;: clock time (optionally with a day offset),
    /// sunrise/sunset offset, or a program's last run time. Specific dates are kept raw.
    /// </summary>
    private static JsonObject ParseTime(XElement holder)
    {
        var inner = string.Concat(holder.Nodes().Select(n => n.ToString(SaveOptions.DisableFormatting)));
        if (holder.Element("date") is not null)
            return new JsonObject { ["kind"] = "raw", ["xml"] = inner };

        if (holder.Element("time") is { } time)
        {
            var o = new JsonObject { ["kind"] = "time", ["seconds"] = Int(time.Value) };
            if (Int(holder.Element("day")?.Value) is var day and not 0) o["dayOffset"] = day;
            return o;
        }
        if (holder.Element("sunrise") is { } sr) return new JsonObject { ["kind"] = "sunrise", ["seconds"] = Int(sr.Value) };
        if (holder.Element("sunset") is { } ss) return new JsonObject { ["kind"] = "sunset", ["seconds"] = Int(ss.Value) };
        if (holder.Element("lastruntime") is { } lr)
            return new JsonObject
            {
                ["kind"] = "lastRun",
                ["refId"] = Hex(Int(lr.Element("refid")?.Value)),
                ["seconds"] = Int(lr.Element("seconds")?.Value),
                ["daily"] = lr.Element("daily") is not null,
            };
        return new JsonObject { ["kind"] = "raw", ["xml"] = inner };
    }

    // ---------------------------------------------------------------- actions

    private static JsonArray ParseActions(XElement? list)
    {
        var result = new JsonArray();
        foreach (var a in list?.Elements() ?? [])
        {
            var action = ParseAction(a);
            action["xml"] ??= Xml(a);
            result.Add(action);
        }
        return result;
    }

    private static readonly HashSet<string> ProgramActions =
        ["runif", "runthen", "runelse", "stop", "enable", "disable", "rebootrun", "rebootnotrun"];

    private static JsonObject ParseAction(XElement a)
    {
        var name = a.Name.LocalName;
        if (ProgramActions.Contains(name))
            return new JsonObject { ["type"] = "program", ["action"] = name, ["refId"] = Hex(Int(a.Value)) };

        return name switch
        {
            "cmd" => new JsonObject
            {
                ["type"] = "cmd",
                ["node"] = Attr(a, "node"),
                ["cmd"] = Attr(a, "id"),
                ["value"] = ParseValue(a.Element("p")?.Element("val")),
            },
            "wait" => new JsonObject
            {
                ["type"] = "wait",
                ["seconds"] = DurationSeconds(a),
                ["random"] = a.Element("random") is not null,
            },
            "repeat" when a.Element("every") is { } every => new JsonObject
            {
                ["type"] = "repeat",
                ["every"] = DurationSeconds(every),
                ["random"] = every.Element("random") is not null || a.Element("random") is not null,
            },
            "repeat" when a.Element("for")?.Element("times") is { } times => new JsonObject
            {
                ["type"] = "repeat",
                ["times"] = Int(times.Value),
                ["random"] = a.Descendants("random").Any(),
            },
            "var" => ParseVariable(a, "action"),
            "net" => new JsonObject
            {
                ["type"] = "net",
                ["kind"] = a.Element("cmd")?.Value == "5" ? "wol" : a.Element("cmd")?.Value == "6" ? "resource" : "other",
                ["cmd"] = a.Element("cmd")?.Value,
                ["resourceId"] = a.Element("parm")?.Value,
            },
            "notify" => new JsonObject
            {
                ["type"] = "notify",
                ["content"] = Attr(a, "content"),
                ["group"] = a.Value,
            },
            _ => Raw(a),
        };
    }

    // ---------------------------------------------------------------- shared

    private static JsonObject ParseVariable(XElement v, string role)
    {
        var o = new JsonObject
        {
            ["type"] = "var",
            ["varType"] = Int(Attr(v, "type")),
            ["varId"] = Int(Attr(v, "id")),
            ["op"] = v.Element("op")?.Value,
        };
        // The right-hand side is either a literal <val> or another variable <var id type/>.
        if (v.Element("val") is { } val) o["value"] = ParseValue(val);
        else if (v.Element("var") is { } rhs)
            o["rhsVar"] = new JsonObject { ["varType"] = Int(Attr(rhs, "type")), ["varId"] = Int(Attr(rhs, "id")) };
        _ = role;
        return o;
    }

    private static JsonObject? ParseValue(XElement? val) => val is null
        ? null
        : new JsonObject
        {
            ["value"] = val.Value,
            ["uom"] = Attr(val, "uom"),
            ["prec"] = int.TryParse(Attr(val, "prec"), out var prec) ? prec : 0,
        };

    private static int DurationSeconds(XElement e) =>
        Int(e.Element("hours")?.Value) * 3600 + Int(e.Element("minutes")?.Value) * 60 + Int(e.Element("seconds")?.Value);

    private static JsonObject Raw(XElement e) =>
        new() { ["type"] = "raw", ["tag"] = e.Name.LocalName, ["xml"] = Xml(e) };

    private static string Xml(XElement e) => e.ToString(SaveOptions.DisableFormatting);

    private static string? Attr(XElement e, string name) => (string?)e.Attribute(name);
    private static int Int(string? s) => int.TryParse(s?.Trim(), out var v) ? v : 0;
    private static string Truncate(string s, int n) => s.Length <= n ? s : s[..n] + "…";

    [GeneratedRegex(@"<key>(.*?)</key>", RegexOptions.Singleline)] private static partial Regex KeyRegex();
    [GeneratedRegex(@"<d2d>.*?</d2d>", RegexOptions.Singleline)] private static partial Regex D2DRegex();
    [GeneratedRegex(@"&(?!amp;|lt;|gt;|quot;|apos;|#)")] private static partial Regex BareAmpersand();
}
