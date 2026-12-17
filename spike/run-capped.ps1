<#
  Runs a command inside a Windows Job Object with a hard memory ceiling,
  to prove the PDF renderer fits on a small VPS.

  JOB_OBJECT_LIMIT_JOB_MEMORY caps the COMMITTED memory of every process in
  the job, including Chromium's children (Windows 8+ nests job objects, so
  Chromium's own sandbox jobs sit underneath ours). If the job exceeds the
  cap, allocations start failing and the run dies - which is exactly the
  failure we want to detect.

  Usage: powershell -NoProfile -File spike/run-capped.ps1 -LimitMB 1024 -Command "node spike/pdf-spike.mjs"
#>
param(
  [int]$LimitMB = 1024,
  [string]$Command = "node spike/pdf-spike.mjs"
)

$ErrorActionPreference = "Stop"

Add-Type -Language CSharp @"
using System;
using System.Runtime.InteropServices;

public static class JobCap {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern IntPtr CreateJobObject(IntPtr a, string name);

  [DllImport("kernel32.dll", SetLastError=true)]
  static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint len);

  [DllImport("kernel32.dll", SetLastError=true)]
  static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);

  [StructLayout(LayoutKind.Sequential)]
  struct IO_COUNTERS { public ulong a,b,c,d,e,f; }

  [StructLayout(LayoutKind.Sequential)]
  struct JOBOBJECT_BASIC_LIMIT_INFORMATION {
    public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
    public uint LimitFlags;
    public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
    public uint ActiveProcessLimit;
    public UIntPtr Affinity;
    public uint PriorityClass, SchedulingClass;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
    public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
    public IO_COUNTERS IoInfo;
    public UIntPtr ProcessMemoryLimit, JobMemoryLimit;
    public UIntPtr PeakProcessMemoryUsed, PeakJobMemoryUsed;
  }

  const int ExtendedLimitInformation = 9;
  const uint JOB_OBJECT_LIMIT_JOB_MEMORY = 0x00000200;
  const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;

  public static IntPtr Create(ulong limitBytes) {
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    if (job == IntPtr.Zero) throw new Exception("CreateJobObject failed");

    var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
    info.BasicLimitInformation.LimitFlags =
      JOB_OBJECT_LIMIT_JOB_MEMORY | JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    info.JobMemoryLimit = new UIntPtr(limitBytes);

    int len = Marshal.SizeOf(info);
    IntPtr p = Marshal.AllocHGlobal(len);
    Marshal.StructureToPtr(info, p, false);
    bool ok = SetInformationJobObject(job, ExtendedLimitInformation, p, (uint)len);
    Marshal.FreeHGlobal(p);
    if (!ok) throw new Exception("SetInformationJobObject failed: " + Marshal.GetLastWin32Error());
    return job;
  }

  public static void Assign(IntPtr job, IntPtr procHandle) {
    if (!AssignProcessToJobObject(job, procHandle))
      throw new Exception("AssignProcessToJobObject failed: " + Marshal.GetLastWin32Error());
  }
}
"@

Write-Host "=== Running under a hard $LimitMB MB job-object cap ==="
Write-Host "Command: $Command"
Write-Host ""

$job = [JobCap]::Create([uint64]$LimitMB * 1MB)

# Start suspended-ish: CreateProcess then assign immediately. Starting cmd.exe
# as the shim means every descendant (node, chromium) lands inside the job.
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = "cmd.exe"
$psi.Arguments = "/c $Command"
$psi.UseShellExecute = $false
$psi.WorkingDirectory = (Get-Location).Path

$proc = [System.Diagnostics.Process]::Start($psi)
[JobCap]::Assign($job, $proc.Handle)

$proc.WaitForExit()
$code = $proc.ExitCode

Write-Host ""
if ($code -eq 0) {
  Write-Host "RESULT: PASSED under $LimitMB MB cap (exit 0)"
} else {
  Write-Host "RESULT: FAILED under $LimitMB MB cap (exit $code)"
}
exit $code
