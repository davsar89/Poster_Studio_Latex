import { execFile, spawn } from 'node:child_process';

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/** Run an executable with an argument array (never through a shell). */
export function run(cmd: string, args: string[], opts: { cwd?: string; timeoutMs?: number } = {}): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, windowsHide: true, shell: false });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill();
        }, opts.timeoutMs)
      : null;
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: stderr + String(err), timedOut });
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

export interface ToolInfo {
  name: string;
  found: boolean;
  version?: string;
  hint?: string;
}

const cache = new Map<string, Promise<ToolInfo>>();

export function probe(name: string, args = ['--version'], hint?: string): Promise<ToolInfo> {
  if (!cache.has(name))
    cache.set(
      name,
      new Promise((resolve) => {
        execFile(name, args, { windowsHide: true, timeout: 20000 }, (err, stdout, stderr) => {
          if (err && (err as any).code === 'ENOENT') resolve({ name, found: false, hint });
          else resolve({ name, found: true, version: (stdout || stderr).split('\n')[0].trim() });
        });
      }),
    );
  return cache.get(name)!;
}

export async function setupReport(): Promise<ToolInfo[]> {
  return Promise.all([
    probe('pdflatex', ['--version'], 'Install MiKTeX (https://miktex.org) or TeX Live and make sure pdflatex is on PATH.'),
    probe('bibtex', ['--version'], 'Part of MiKTeX / TeX Live.'),
    probe('epstopdf', ['--version'], 'Needed only for EPS images (part of MiKTeX / TeX Live).'),
    ghostscriptInfo(),
  ]);
}

/**
 * Ghostscript's usual names, best first: an installed Ghostscript before MiKTeX's own copy (mgs), which is old
 * (9.25 in MiKTeX 24) and crashes on many PDF figures with the pngalpha device.
 */
export const GHOSTSCRIPT_NAMES = ['gswin64c', 'gs', 'mgs'];

/** Ghostscript under any of its usual names (MiKTeX ships it as mgs). */
async function ghostscriptInfo(): Promise<ToolInfo> {
  for (const name of GHOSTSCRIPT_NAMES) {
    const t = await probe(name, ['--version']);
    if (t.found) return { ...t, name: `ghostscript (${name})` };
  }
  return { name: 'ghostscript', found: false, hint: 'Optional: used for previews of PDF/EPS images (MiKTeX includes it as mgs).' };
}
