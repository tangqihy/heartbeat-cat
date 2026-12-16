param([switch]$IncludeWindowTitle)

[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class FGWin {
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Auto)]
  public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
$h = [FGWin]::GetForegroundWindow()
$observedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
if ($h -eq [IntPtr]::Zero) { return }
$procId = [uint32]0
[FGWin]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null
$p = Get-Process -Id $procId -ErrorAction SilentlyContinue
if (!$p) { return }
$title = ''
if ($IncludeWindowTitle) {
  $sb = New-Object Text.StringBuilder 512
  [FGWin]::GetWindowText($h, $sb, 512) | Out-Null
  if ($h -eq [FGWin]::GetForegroundWindow()) { $title = $sb.ToString() }
}
[PSCustomObject]@{ appName = $p.ProcessName; title = $title; observedAt = $observedAt } | ConvertTo-Json -Compress
