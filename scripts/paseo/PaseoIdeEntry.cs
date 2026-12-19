using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal static class PaseoIdeEntry
{
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);

    private static string FindNode(string root)
    {
        string local = Path.Combine(root, "node.exe");
        if (File.Exists(local)) return local;
        foreach (string entry in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator))
        {
            string directory = entry.Trim().Trim('"');
            if (directory.Length < 3 || directory[1] != ':' || (directory[2] != '\\' && directory[2] != '/')) continue;
            string candidate = Path.Combine(directory, "node.exe");
            if (File.Exists(candidate)) return candidate;
        }
        throw new FileNotFoundException("找不到 node.exe。请安装 Windows x64 Node.js v26 或更新版本。");
    }

    // ProcessStartInfo on .NET Framework takes a Windows command line.
    private static string QuoteArgument(string value)
    {
        var result = new StringBuilder("\"");
        int slashes = 0;
        foreach (char character in value)
        {
            if (character == '\\') { slashes++; continue; }
            result.Append('\\', character == '"' ? slashes * 2 + 1 : slashes);
            result.Append(character);
            slashes = 0;
        }
        return result.Append('\\', slashes * 2).Append('"').ToString();
    }

    private static void BringPaseoForward(string output)
    {
        int pid = 0;
        foreach (string line in output.Split('\n'))
        {
            const string prefix = "PASEO_PID=";
            if (line.StartsWith(prefix, StringComparison.Ordinal))
                int.TryParse(line.Substring(prefix.Length).Trim(), out pid);
        }
        if (pid <= 0) return;
        try
        {
            using (var app = Process.GetProcessById(pid))
            {
                for (int attempt = 0; attempt < 10 && !app.HasExited; attempt++)
                {
                    app.Refresh();
                    if (!String.Equals(app.ProcessName, "Paseo", StringComparison.OrdinalIgnoreCase)) return;
                    IntPtr window = app.MainWindowHandle;
                    if (window != IntPtr.Zero)
                    {
                        if (IsIconic(window)) ShowWindowAsync(window, 9);
                        SetForegroundWindow(window);
                        return;
                    }
                    Thread.Sleep(100);
                }
            }
        }
        catch (ArgumentException) { }
        catch (InvalidOperationException) { }
        catch (System.ComponentModel.Win32Exception) { }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string script = Path.Combine(root, "scripts", "paseo", "start-paseo-ide.mjs");
            if (!File.Exists(script)) throw new FileNotFoundException("Paseo IDE 启动脚本缺失，请重新安装。");
            var command = new StringBuilder(QuoteArgument(script));
            foreach (string argument in args) command.Append(' ').Append(QuoteArgument(argument));
            var settings = new ProcessStartInfo
            {
                FileName = FindNode(root),
                Arguments = command.ToString(),
                WorkingDirectory = Environment.CurrentDirectory,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            using (var child = Process.Start(settings))
            {
                var output = child.StandardOutput.ReadToEndAsync();
                var error = child.StandardError.ReadToEndAsync();
                child.WaitForExit();
                if (child.ExitCode == 0) BringPaseoForward(output.Result);
                else
                {
                    string detail = error.Result.Trim();
                    if (detail.Length > 1200) detail = detail.Substring(0, 1200) + "…";
                    ShowError(detail.Length > 0 ? detail : "Paseo IDE 启动失败，退出码 " + child.ExitCode + "。");
                }
                return child.ExitCode;
            }
        }
        catch (Exception error)
        {
            ShowError("无法启动 Paseo IDE。\r\n" + error.Message);
            return 1;
        }
    }

    private static void ShowError(string message)
    {
        MessageBox.Show(message, "Code-Paseo-IDE", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}
