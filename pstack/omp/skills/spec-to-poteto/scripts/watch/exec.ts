// Run external commands with a hard timeout; tracks live children so a stopping watchdog can kill them.

export interface ExecResult {
  /** Exit code; 124 when the timeout killed the process; 127 when it could not be spawned. */
  code: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export interface ExecOptions {
  env?: Record<string, string | undefined>;
  cwd?: string;
  timeoutMs?: number;
}

const liveChildren = new Set<{ kill(signal?: number | NodeJS.Signals): void }>();

export async function exec(cmd: string[], opts: ExecOptions = {}): Promise<ExecResult> {
  let proc: ReturnType<typeof Bun.spawn>;
  try {
    proc = Bun.spawn(cmd, {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: opts.env as Record<string, string> | undefined,
      cwd: opts.cwd,
    });
  } catch (error) {
    return { code: 127, stdout: "", stderr: String(error), timedOut: false };
  }
  liveChildren.add(proc);
  let timedOut = false;
  const timer = opts.timeoutMs
    ? setTimeout(() => {
        timedOut = true;
        proc.kill("SIGKILL");
      }, opts.timeoutMs)
    : undefined;
  try {
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout as ReadableStream).text(),
      new Response(proc.stderr as ReadableStream).text(),
      proc.exited,
    ]);
    return { code: timedOut ? 124 : code, stdout, stderr, timedOut };
  } finally {
    if (timer) clearTimeout(timer);
    liveChildren.delete(proc);
  }
}

export function killLiveChildren(): void {
  for (const child of liveChildren) {
    try {
      child.kill("SIGKILL");
    } catch {
      // Already gone.
    }
  }
  liveChildren.clear();
}
