namespace IsyConsole.Isy;

public sealed class IsyOptions
{
    /// <summary>Base URL of the controller, e.g. http://192.168.1.50 (env ISY_URL).</summary>
    public string Url { get; set; } = "";
    public string User { get; set; } = "";
    public string Password { get; set; } = "";

    /// <summary>The ISY994 ships with a self-signed certificate, so https is accepted without validation by default.</summary>
    public bool AllowSelfSignedCert { get; set; } = true;

    /// <summary>Where backups are written (env ISY_DATA_DIR; /app/data in the container, mounted from ./data).</summary>
    public string DataDirectory { get; set; } = "data";

    public bool IsConfigured =>
        Uri.TryCreate(Url, UriKind.Absolute, out _) && User.Length > 0 && Password.Length > 0;

    public Uri BaseUri => new(Url.TrimEnd('/') + "/");

    public string BasicAuth =>
        Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes($"{User}:{Password}"));
}
