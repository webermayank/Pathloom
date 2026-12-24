import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { CredentialStore } from './ai.types.js';

const execFileAsync = promisify(execFile);
const SERVICE_NAME = 'pathloom-ai';
const WINDOWS_TARGET_PREFIX = 'Pathloom/ai/';

const WINDOWS_CRED_CSHARP = `
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class PathloomCredMan {
  private const uint CRED_TYPE_GENERIC = 1;
  private const uint CRED_PERSIST_LOCAL_MACHINE = 2;

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct CREDENTIAL {
    public uint Flags;
    public uint Type;
    public string TargetName;
    public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint CredentialBlobSize;
    public IntPtr CredentialBlob;
    public uint Persist;
    public uint AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias;
    public string UserName;
  }

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool CredWriteW([In] ref CREDENTIAL userCredential, [In] uint flags);

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool CredReadW(string target, uint type, uint reservedFlag, out IntPtr credentialPtr);

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool CredDeleteW(string target, uint type, uint flags);

  [DllImport("advapi32.dll", SetLastError = true)]
  private static extern void CredFree(IntPtr cred);

  public static bool Write(string target, string userName, string secret) {
    byte[] bytes = Encoding.UTF8.GetBytes(secret);
    IntPtr blob = Marshal.AllocHGlobal(bytes.Length);
    try {
      Marshal.Copy(bytes, 0, blob, bytes.Length);
      CREDENTIAL cred = new CREDENTIAL {
        Type = CRED_TYPE_GENERIC,
        TargetName = target,
        UserName = userName,
        CredentialBlobSize = (uint)bytes.Length,
        CredentialBlob = blob,
        Persist = CRED_PERSIST_LOCAL_MACHINE,
        Comment = "Pathloom AI explanation provider credential"
      };
      return CredWriteW(ref cred, 0);
    } finally {
      for (int i = 0; i < bytes.Length; i++) bytes[i] = 0;
      Marshal.FreeHGlobal(blob);
    }
  }

  public static string Read(string target) {
    IntPtr credPtr;
    if (!CredReadW(target, CRED_TYPE_GENERIC, 0, out credPtr)) {
      return null;
    }
    try {
      CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(credPtr, typeof(CREDENTIAL));
      if (cred.CredentialBlobSize == 0 || cred.CredentialBlob == IntPtr.Zero) {
        return null;
      }
      byte[] bytes = new byte[cred.CredentialBlobSize];
      Marshal.Copy(cred.CredentialBlob, bytes, 0, bytes.Length);
      try {
        return Encoding.UTF8.GetString(bytes);
      } finally {
        for (int i = 0; i < bytes.Length; i++) bytes[i] = 0;
      }
    } finally {
      CredFree(credPtr);
    }
  }

  public static bool Delete(string target) {
    return CredDeleteW(target, CRED_TYPE_GENERIC, 0);
  }
}
`;

function buildWindowsPowerShellCommand(action: 'get' | 'set' | 'remove', target: string): string {
  const escapedTarget = target.replace(/'/g, "''");
  const base = `$ErrorActionPreference = 'Stop'; Add-Type -TypeDefinition @'\n${WINDOWS_CRED_CSHARP}\n'@; `;

  if (action === 'get') {
    return `${base}$val = [PathloomCredMan]::Read('${escapedTarget}'); if ($null -ne $val) { [Console]::Out.Write($val) }`;
  }
  if (action === 'set') {
    return `${base}$secret = [Console]::In.ReadToEnd(); if (-not [PathloomCredMan]::Write('${escapedTarget}', 'pathloom', $secret)) { exit 1 }`;
  }
  return `${base}[void][PathloomCredMan]::Delete('${escapedTarget}')`;
}

function runWindowsPowerShell(script: string, stdinData?: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const child = execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 15_000, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          reject(new Error('Windows Credential Manager operation failed.'));
          return;
        }
        resolve(stdout);
      },
    );
    if (stdinData !== undefined) {
      child.stdin?.write(stdinData, 'utf8');
    }
    child.stdin?.end();
  });
}

function createWindowsCredentialStore(): CredentialStore {
  return {
    name: 'Windows Credential Manager',
    isSupported: () => true,
    get: async (account) => {
      try {
        const target = `${WINDOWS_TARGET_PREFIX}${account}`;
        const stdout = await runWindowsPowerShell(buildWindowsPowerShellCommand('get', target));
        return stdout.length > 0 ? stdout : null;
      } catch {
        return null;
      }
    },
    set: async (account, secret) => {
      try {
        const target = `${WINDOWS_TARGET_PREFIX}${account}`;
        await runWindowsPowerShell(buildWindowsPowerShellCommand('set', target), secret);
        return true;
      } catch {
        return false;
      }
    },
    remove: async (account) => {
      try {
        const target = `${WINDOWS_TARGET_PREFIX}${account}`;
        await runWindowsPowerShell(buildWindowsPowerShellCommand('remove', target));
        return true;
      } catch {
        return false;
      }
    },
  };
}

/**
 * Cross-platform OS credential store adapter using native system utilities (no native addons):
 * - Windows: Windows Credential Manager via advapi32.dll (CredWriteW/CredReadW/CredDeleteW, stdin transfer)
 * - Linux: libsecret via `secret-tool` (when installed, stdin transfer)
 * - macOS: disabled until a safe non-argv Keychain integration (native Security.framework addon or
 *   macOS-verified helper) is available; users should set PATHLOOM_AI_API_KEY (or GEMINI_API_KEY).
 */
export function createSystemCredentialStore(
  platform: NodeJS.Platform = process.platform,
): CredentialStore {
  if (platform === 'win32') {
    return createWindowsCredentialStore();
  }

  if (platform === 'darwin') {
    return {
      name: 'Disabled on macOS (use PATHLOOM_AI_API_KEY or GEMINI_API_KEY env var)',
      isSupported: () => false,
      get: () => Promise.resolve(null),
      set: () => Promise.resolve(false),
      remove: () => Promise.resolve(false),
    };
  }

  if (platform === 'linux') {
    return {
      name: 'Linux Secret Service (secret-tool)',
      isSupported: () => true,
      get: async (account) => {
        try {
          const { stdout } = await execFileAsync('secret-tool', [
            'lookup',
            'service',
            SERVICE_NAME,
            'account',
            account,
          ]);
          const trimmed = stdout.trim();
          return trimmed.length > 0 ? trimmed : null;
        } catch {
          return null;
        }
      },
      set: async (account, secret) => {
        return await new Promise<boolean>((resolve) => {
          const child = execFile(
            'secret-tool',
            ['store', '--label=Pathloom AI API Key', 'service', SERVICE_NAME, 'account', account],
            (err) => resolve(!err),
          );
          child.stdin?.write(secret);
          child.stdin?.end();
        });
      },
      remove: async (account) => {
        try {
          await execFileAsync('secret-tool', [
            'clear',
            'service',
            SERVICE_NAME,
            'account',
            account,
          ]);
          return true;
        } catch {
          return false;
        }
      },
    };
  }

  return {
    name: 'Unavailable on this platform (use PATHLOOM_AI_API_KEY env var)',
    isSupported: () => false,
    get: () => Promise.resolve(null),
    set: () => Promise.resolve(false),
    remove: () => Promise.resolve(false),
  };
}
