param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('WorkingSets', 'StandbyList')]
  [string]$Action,

  [string]$ProcessIds = '',
  [string]$ResultFile = ''
)

$ErrorActionPreference = 'Stop'

function Write-FznResult {
  param(
    [Parameter(Mandatory = $true)]
    [hashtable]$Value
  )

  $json = $Value | ConvertTo-Json -Compress

  if ($ResultFile) {
    [System.IO.File]::WriteAllText(
      $ResultFile,
      $json,
      [System.Text.UTF8Encoding]::new($false)
    )
  }

  Write-Output $json
}

$nativeSource = @'
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace FznMemoryTools {
  public static class Native {
    private const uint PROCESS_SET_QUOTA = 0x0100;
    private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    private const uint TOKEN_ADJUST_PRIVILEGES = 0x0020;
    private const uint TOKEN_QUERY = 0x0008;
    private const uint SE_PRIVILEGE_ENABLED = 0x00000002;
    private const int ERROR_NOT_ALL_ASSIGNED = 1300;
    private const int SYSTEM_MEMORY_LIST_INFORMATION = 80;
    private const int MEMORY_PURGE_STANDBY_LIST = 4;

    [StructLayout(LayoutKind.Sequential)]
    private struct LUID {
      public uint LowPart;
      public int HighPart;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct TOKEN_PRIVILEGES {
      public uint PrivilegeCount;
      public LUID Luid;
      public uint Attributes;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(
      uint desiredAccess,
      bool inheritHandle,
      int processId
    );

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr handle);

    [DllImport("psapi.dll", SetLastError = true)]
    private static extern bool EmptyWorkingSet(IntPtr process);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool OpenProcessToken(
      IntPtr processHandle,
      uint desiredAccess,
      out IntPtr tokenHandle
    );

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool LookupPrivilegeValue(
      string systemName,
      string name,
      out LUID luid
    );

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool AdjustTokenPrivileges(
      IntPtr tokenHandle,
      bool disableAllPrivileges,
      ref TOKEN_PRIVILEGES newState,
      int bufferLength,
      IntPtr previousState,
      IntPtr returnLength
    );

    [DllImport("ntdll.dll")]
    private static extern int NtSetSystemInformation(
      int informationClass,
      ref int information,
      int informationLength
    );

    public static bool TrimWorkingSet(int processId) {
      IntPtr process = OpenProcess(
        PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION,
        false,
        processId
      );

      if (process == IntPtr.Zero) return false;

      try {
        return EmptyWorkingSet(process);
      } finally {
        CloseHandle(process);
      }
    }

    public static void EmptyStandbyList() {
      IntPtr token;
      if (!OpenProcessToken(
        Process.GetCurrentProcess().Handle,
        TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY,
        out token
      )) {
        throw new Win32Exception(Marshal.GetLastWin32Error());
      }

      try {
        LUID luid;
        if (!LookupPrivilegeValue(null, "SeProfileSingleProcessPrivilege", out luid)) {
          throw new Win32Exception(Marshal.GetLastWin32Error());
        }

        TOKEN_PRIVILEGES privileges = new TOKEN_PRIVILEGES {
          PrivilegeCount = 1,
          Luid = luid,
          Attributes = SE_PRIVILEGE_ENABLED
        };

        if (!AdjustTokenPrivileges(
          token,
          false,
          ref privileges,
          0,
          IntPtr.Zero,
          IntPtr.Zero
        )) {
          throw new Win32Exception(Marshal.GetLastWin32Error());
        }

        int privilegeError = Marshal.GetLastWin32Error();
        if (privilegeError == ERROR_NOT_ALL_ASSIGNED) {
          throw new Win32Exception(privilegeError);
        }

        int command = MEMORY_PURGE_STANDBY_LIST;
        int status = NtSetSystemInformation(
          SYSTEM_MEMORY_LIST_INFORMATION,
          ref command,
          sizeof(int)
        );

        if (status != 0) {
          throw new InvalidOperationException(
            "NtSetSystemInformation falhou com NTSTATUS 0x" +
            status.ToString("X8") + "."
          );
        }
      } finally {
        CloseHandle(token);
      }
    }
  }
}
'@

try {
  Add-Type -TypeDefinition $nativeSource -Language CSharp

  if ($Action -eq 'WorkingSets') {
    $ids = @(
      $ProcessIds.Split(',') |
        ForEach-Object { $_.Trim() } |
        Where-Object { $_ -match '^\d+$' } |
        ForEach-Object { [int]$_ } |
        Select-Object -Unique
    )

    $beforeBytes = [int64]0
    $afterBytes = [int64]0
    $trimmed = 0

    foreach ($id in $ids) {
      try {
        $process = Get-Process -Id $id -ErrorAction Stop
        $beforeBytes += [int64]$process.WorkingSet64

        if ([FznMemoryTools.Native]::TrimWorkingSet($id)) {
          $trimmed += 1
        }

        $process.Refresh()
        $afterBytes += [int64]$process.WorkingSet64
      } catch {
        # O processo pode terminar entre a coleta e a limpeza.
      }
    }

    Write-FznResult @{
      ok = $true
      action = 'WorkingSets'
      processCount = $trimmed
      beforeBytes = $beforeBytes
      afterBytes = $afterBytes
      reclaimedBytes = [Math]::Max([int64]0, $beforeBytes - $afterBytes)
    }
    exit 0
  }

  [FznMemoryTools.Native]::EmptyStandbyList()
  Write-FznResult @{
    ok = $true
    action = 'StandbyList'
  }
  exit 0
} catch {
  Write-FznResult @{
    ok = $false
    action = $Action
    message = $_.Exception.Message
  }
  exit 1
}
