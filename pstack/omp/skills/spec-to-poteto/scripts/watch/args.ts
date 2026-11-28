// Command-line parsing for watch-worktree.ts. Flags, defaults and error messages match the old Bash script.

export type Action = "run" | "stop" | "check-once" | "help";

export interface ParsedArgs {
  action: Action;
  detach: boolean;
  name: string;
  workerPane: string;
  mainPane: string;
  mainJsonl: string;
  worktree: string;
  repo: string;
  pollSec: number;
  confirmNeeded: number;
  settleSec: number;
  mainWaitMax: number;
  mainWaitStep: number;
  /** Epoch seconds; undefined when not given (callers default to "now"). */
  startedAt: number | undefined;
  startupGraceSec: number;
}

export type ParseResult = { ok: true; args: ParsedArgs } | { ok: false; message: string; exitCode: number };

export const USAGE = `Usage:
  watch-worktree.ts [--detach] --name <slug> --worker-pane <id> --main-pane <id> \\
    --worktree <abs-path> [--repo <abs-path>] [--main-jsonl <abs-path>] \\
    [--poll <sec>] [--confirm <n>] [--settle <sec>] [--started-at <epoch>] \\
    [--main-wait-max <n>] [--main-wait-step <sec>] [--startup-grace <sec>]
  watch-worktree.ts --stop --name <slug> [--repo <abs-path>]
  watch-worktree.ts --check-once --worker-pane <id> --worktree <abs-path> [--started-at <epoch>]
`;

type Env = Record<string, string | undefined>;

const fail = (message: string): ParseResult => ({ ok: false, message: `watch-worktree: ${message}`, exitCode: 2 });

const STRING_FLAGS = {
  "--name": "name",
  "--worker-pane": "workerPane",
  "--main-pane": "mainPane",
  "--main-jsonl": "mainJsonl",
  "--worktree": "worktree",
  "--repo": "repo",
} as const;

const NUMBER_FLAGS = {
  "--poll": "pollSec",
  "--confirm": "confirmNeeded",
  "--settle": "settleSec",
  "--main-wait-max": "mainWaitMax",
  "--main-wait-step": "mainWaitStep",
  "--startup-grace": "startupGraceSec",
  "--started-at": "startedAt",
} as const;

const INTEGER_FLAGS = new Set(["--confirm", "--main-wait-max", "--started-at"]);

export function parseArgs(argv: string[], env: Env): ParseResult {
  const args: ParsedArgs = {
    action: "run",
    detach: false,
    name: "",
    workerPane: "",
    mainPane: env.TERN_PANE ?? "",
    mainJsonl: env.PI_SESSION_FILE ?? "",
    worktree: "",
    repo: "",
    pollSec: 5,
    confirmNeeded: 2,
    settleSec: 1,
    mainWaitMax: 400,
    mainWaitStep: 3,
    startedAt: undefined,
    startupGraceSec: 30,
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--detach") args.detach = true;
    else if (flag === "--stop") args.action = "stop";
    else if (flag === "--check-once") args.action = "check-once";
    else if (flag === "--help" || flag === "-h") return { ok: true, args: { ...args, action: "help" } };
    else if (flag in STRING_FLAGS || flag in NUMBER_FLAGS) {
      if (i + 1 >= argv.length) return fail(`${flag} requires a value`);
      const value = argv[++i];
      if (flag in STRING_FLAGS) {
        args[STRING_FLAGS[flag as keyof typeof STRING_FLAGS]] = value;
      } else {
        if (flag === "--started-at" && value === "") continue;
        const number = Number(value);
        const valid =
          value.trim() !== "" && Number.isFinite(number) && number >= 0 && (!INTEGER_FLAGS.has(flag) || Number.isInteger(number));
        if (!valid) {
          const kind = INTEGER_FLAGS.has(flag) ? "a non-negative integer" : "a non-negative number";
          return fail(`${flag} must be ${kind} (got '${value}')`);
        }
        args[NUMBER_FLAGS[flag as keyof typeof NUMBER_FLAGS]] = number;
      }
    } else {
      return fail(`unknown flag ${flag}`);
    }
  }
  return { ok: true, args };
}
