using System.IO.Compression;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;

namespace IsyConsole.Isy;

public sealed record BackupInfo(string Name, long Size, DateTime Created, string? ControllerId, int Files, bool Valid, string? Problem);

public sealed record BackupJob(
    string Kind, string State, string Step, int Done, int Total, string? File, string? Error, DateTime Started, DateTime? Finished);

/// <summary>
/// Whole-controller backup and restore, compatible with the Java console's archives
/// (docs/isy-api/console-protocol.md §2): an outer zip holding one inner zip per controller, named
/// "&lt;uuid with ':' → '.'&gt;.zip", whose entries are the /CONF files with their absolute paths.
/// One job (backup or restore) runs at a time; progress is polled by the UI.
/// </summary>
public sealed partial class BackupService(IServiceScopeFactory scopes, IOptions<IsyOptions> options, ILogger<BackupService> log)
{
    private readonly Lock _lock = new();
    private BackupJob? _job;

    public BackupJob? Current { get { lock (_lock) return _job; } }

    private string Directory => Path.Combine(options.Value.DataDirectory, "backups", "isy");

    // ---------------------------------------------------------------- listing & files

    public IReadOnlyList<BackupInfo> List()
    {
        if (!System.IO.Directory.Exists(Directory)) return [];
        return new DirectoryInfo(Directory).GetFiles("*.zip")
            .OrderByDescending(f => f.LastWriteTimeUtc)
            .Select(f =>
            {
                var (inner, problem) = Inspect(f.FullName, controllerId: null);
                return new BackupInfo(f.Name, f.Length, f.LastWriteTime, inner?.ControllerId, inner?.Files.Count ?? 0, problem is null, problem);
            })
            .ToList();
    }

    public string PathFor(string name)
    {
        if (!SafeName().IsMatch(name)) throw new IsyException("Invalid backup name.", 400);
        var path = Path.Combine(Directory, name);
        if (!File.Exists(path)) throw new IsyException("No such backup.", 404);
        return path;
    }

    public void Delete(string name) => File.Delete(PathFor(name));

    /// <summary>Stores an uploaded archive (e.g. one made by the Java console) after checking it.</summary>
    public async Task<BackupInfo> SaveUploadAsync(Stream body, string? fileName, CancellationToken ct)
    {
        System.IO.Directory.CreateDirectory(Directory);
        var baseName = Path.GetFileNameWithoutExtension(fileName ?? "backup");
        baseName = Regex.Replace(baseName, @"[^\w.\- ]", "_");
        var name = $"uploaded-{DateTime.Now:yyyyMMdd-HHmmss}-{baseName}.zip";
        var path = Path.Combine(Directory, name);
        await using (var file = File.Create(path)) await body.CopyToAsync(file, ct);

        var (inner, problem) = Inspect(path, controllerId: null);
        if (problem is not null)
        {
            File.Delete(path);
            throw new IsyException($"That file isn't an ISY backup: {problem}", 400);
        }
        var info = new FileInfo(path);
        return new BackupInfo(name, info.Length, info.LastWriteTime, inner!.ControllerId, inner.Files.Count, true, null);
    }

    // ---------------------------------------------------------------- backup

    public BackupJob StartBackup() => Start("backup", ct => BackupAsync(prefix: null, ct));

    private async Task<string> BackupAsync(string? prefix, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var isy = scope.ServiceProvider.GetRequiredService<IsyClient>();

        Progress("Reading controller information", 0, 0);
        var system = await isy.GetSystemInfoAsync(ct);
        var uuid = system.Uuid ?? throw new IsyException("The controller didn't report its id.");
        var files = await isy.ListConfigFilesAsync(ct);

        using var innerStream = new MemoryStream();
        using (var inner = new ZipArchive(innerStream, ZipArchiveMode.Create, leaveOpen: true))
        {
            for (var i = 0; i < files.Count; i++)
            {
                Progress("Reading configuration files", i, files.Count);
                var bytes = await isy.ReadConfigFileAsync(files[i], ct);
                var entry = inner.CreateEntry(files[i], CompressionLevel.Optimal);
                await using var es = entry.Open();
                await es.WriteAsync(bytes, ct);
            }
        }
        Progress("Saving", files.Count, files.Count);

        System.IO.Directory.CreateDirectory(Directory);
        var name = $"{prefix}ISY-Backup.v{system.Firmware}__{DateTime.Now:yyyy.MM.dd_HH.mm.ss}.zip";
        var path = Path.Combine(Directory, name);
        var temp = path + ".tmp";
        await using (var outerFile = File.Create(temp))
        using (var outer = new ZipArchive(outerFile, ZipArchiveMode.Create))
        {
            var entry = outer.CreateEntry($"{uuid.Replace(':', '.')}.zip", CompressionLevel.NoCompression);
            await using var es = entry.Open();
            innerStream.Position = 0;
            await innerStream.CopyToAsync(es, ct);
        }

        var (_, problem) = Inspect(temp, uuid);
        if (problem is not null)
        {
            File.Delete(temp);
            throw new IsyException($"The backup didn't verify: {problem}");
        }
        File.Move(temp, path);
        log.LogInformation("Backed up {Count} files to {Path}", files.Count, path);
        return name;
    }

    // ---------------------------------------------------------------- restore

    private static readonly string[] DefinitionDirectories =
    [
        "", "/GLOBAL", "/GLOBAL/I1", "/GLOBAL/I1/NLS", "/GLOBAL/I1/EDITOR", "/GLOBAL/I1/NODEDEF", "/GLOBAL/I1/LINKDEF",
        "/F1", "/F1/I1", "/F1/I1/NLS", "/F1/I1/EDITOR", "/F1/I1/NODEDEF", "/F1/I1/EMAP", "/F1/I1/LINKDEF",
        "/F4", "/F4/I1", "/F4/I1/NLS", "/F4/I1/EDITOR", "/F4/I1/NODEDEF", "/F4/I1/EMAP", "/F4/I1/LINKDEF",
        "/F6", "/F6/I1", "/F6/I1/NLS", "/F6/I1/EDITOR", "/F6/I1/NODEDEF", "/F6/I1/EMAP", "/F6/I1/LINKDEF",
    ];

    /// <summary>
    /// Restores a backup the way the console does (SystemConfiguration.loadSysConfiguration + UDUpdater.update):
    /// safety backup → ClearConfiguration → mkdir /DEF tree → upload every file with ?load=n → Reboot.
    /// </summary>
    public BackupJob StartRestore(string name, string confirmation, string controllerName, string controllerId)
    {
        if (!string.Equals(confirmation.Trim(), controllerName.Trim(), StringComparison.Ordinal))
            throw new IsyException($"Type the controller's name, '{controllerName}', to confirm the restore.", 400);
        var path = PathFor(name);
        var (inner, problem) = Inspect(path, controllerId);
        if (problem is not null || inner is null) throw new IsyException($"This backup can't be restored: {problem}", 400);
        return Start("restore", ct => RestoreAsync(path, controllerId, ct));
    }

    private async Task<string> RestoreAsync(string path, string controllerId, CancellationToken ct)
    {
        // 1. Never restore without a fresh copy of what is on the controller now.
        var safety = await BackupAsync("before-restore-", ct);

        var (inner, problem) = Inspect(path, controllerId);
        if (inner is null) throw new IsyException($"This backup can't be restored: {problem}");

        using var scope = scopes.CreateScope();
        var isy = scope.ServiceProvider.GetRequiredService<IsyClient>();

        Progress("Clearing the controller's configuration", 0, inner.Files.Count);
        await isy.ClearConfigurationAsync(ct);

        Progress("Creating folders", 0, inner.Files.Count);
        foreach (var dir in DefinitionDirectories) await isy.MakeDirectoryAsync("/DEF" + dir, ct);

        var billingDirs = new HashSet<string>();
        for (var i = 0; i < inner.Files.Count; i++)
        {
            var (file, bytes) = inner.Files[i];
            Progress("Uploading configuration files", i, inner.Files.Count);
            if (file.Contains("/CONF/BILLING", StringComparison.Ordinal))
            {
                var tokens = file.Split('/', StringSplitOptions.RemoveEmptyEntries);
                if (tokens.Length > 3 && int.TryParse(tokens[2], out _) && billingDirs.Add(tokens[2]))
                    await isy.MakeDirectoryAsync($"/CONF/BILLING/{tokens[2]}", ct);
            }
            await isy.UploadFileAsync(file.Replace(" ", "%20"), bytes, ct);
        }

        Progress("Rebooting the controller", inner.Files.Count, inner.Files.Count);
        await isy.RebootAsync(ct);
        log.LogWarning("Restored {Path} ({Count} files); safety backup {Safety}; controller rebooting", path, inner.Files.Count, safety);
        return safety;
    }

    // ---------------------------------------------------------------- archive inspection

    private sealed record InnerArchive(string ControllerId, List<(string Path, byte[] Bytes)> Files);

    /// <summary>
    /// Opens a console-format backup and returns the inner archive for <paramref name="controllerId"/>
    /// (or the only one). Applies the console's own validity rule: it must contain /CONF/0.UND or
    /// /CONF/NODES/UN0001.BIN.
    /// </summary>
    private static (InnerArchive? Inner, string? Problem) Inspect(string path, string? controllerId)
    {
        try
        {
            using var outer = ZipFile.OpenRead(path);
            var inners = outer.Entries.Where(e => e.FullName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)).ToList();
            if (inners.Count == 0) return (null, "it contains no controller archive");

            var wanted = controllerId?.Replace(':', '.');
            var pick = wanted is null
                ? inners.Count == 1 ? inners[0] : null
                : inners.FirstOrDefault(e => Path.GetFileNameWithoutExtension(e.Name).Equals(wanted, StringComparison.OrdinalIgnoreCase))
                  ?? (inners.Count == 1 ? inners[0] : null);
            if (pick is null) return (null, "it holds several controllers and none matches this one");

            using var innerStream = new MemoryStream();
            using (var s = pick.Open()) s.CopyTo(innerStream);
            innerStream.Position = 0;
            using var inner = new ZipArchive(innerStream, ZipArchiveMode.Read);
            var files = new List<(string, byte[])>();
            foreach (var e in inner.Entries)
            {
                if (e.FullName.EndsWith('/')) continue;
                var name = e.FullName.StartsWith('/') ? e.FullName : "/" + e.FullName;
                if (!name.StartsWith("/CONF/", StringComparison.Ordinal) || name.Contains("..", StringComparison.Ordinal))
                    return (null, $"unexpected file {e.FullName}");
                using var es = e.Open();
                using var ms = new MemoryStream();
                es.CopyTo(ms);
                files.Add((name, ms.ToArray()));
            }
            if (!files.Any(f => f.Item1 is "/CONF/0.UND" or "/CONF/NODES/UN0001.BIN"))
                return (null, "it has no /CONF/0.UND or /CONF/NODES/UN0001.BIN (the console rejects such files too)");

            var id = Path.GetFileNameWithoutExtension(pick.Name).Replace('.', ':');
            return (new InnerArchive(id, files), null);
        }
        catch (InvalidDataException)
        {
            return (null, "it isn't a valid zip file");
        }
    }

    // ---------------------------------------------------------------- job plumbing

    private BackupJob Start(string kind, Func<CancellationToken, Task<string>> work)
    {
        lock (_lock)
        {
            if (_job is { State: "running" }) throw new IsyException($"A {_job.Kind} is already running.", 409);
            _job = new BackupJob(kind, "running", "Starting", 0, 0, null, null, DateTime.Now, null);
        }
        _ = Task.Run(async () =>
        {
            try
            {
                var file = await work(CancellationToken.None);
                lock (_lock) _job = _job! with { State = "done", Step = "Finished", File = file, Finished = DateTime.Now };
            }
            catch (Exception ex)
            {
                log.LogError(ex, "{Kind} failed", kind);
                lock (_lock) _job = _job! with { State = "failed", Error = ex.Message, Finished = DateTime.Now };
            }
        });
        return Current!;
    }

    private void Progress(string step, int done, int total)
    {
        lock (_lock) _job = _job! with { Step = step, Done = done, Total = total };
    }

    [GeneratedRegex(@"^[\w.\- ]+\.zip$")] private static partial Regex SafeName();
}
