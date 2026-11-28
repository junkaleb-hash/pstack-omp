// Pure parsers for `tern ls --json`, `tern inspect --json` and `tern process --json` output.
import type { ForegroundKind, PaneMeta, PaneStatus, Working } from "./types";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Pane ids are integers; anything else can never match a block. */
export function parsePaneId(pane: string): number | null {
  return /^-?\d+$/.test(pane.trim()) ? Number(pane) : null;
}

function* blocksOf(data: Json): Generator<Json> {
  for (const session of list(data.sessions)) {
    if (!isObject(session)) continue;
    for (const tab of list(session.tabs)) {
      if (!isObject(tab)) continue;
      for (const block of list(tab.blocks)) if (isObject(block)) yield block;
    }
  }
}

/** A block that is not live, or has an exit status, is exited. */
function blockStatus(block: Json): "live" | "exited" {
  return block.live === false || (block.exited !== null && block.exited !== undefined) ? "exited" : "live";
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** `tern ls --json` → status of the block with this id; "missing" when absent or unparsable. */
export function paneStateFromLs(lsJson: string, pane: string): PaneStatus {
  const target = parsePaneId(pane);
  const data = parseJson(lsJson);
  if (target === null || !isObject(data)) return "missing";
  for (const block of blocksOf(data)) if (block.id === target) return blockStatus(block);
  return "missing";
}

/**
 * `tern inspect --json` → pane meta, or null when the output is unusable
 * (callers then fall back to `tern ls --json`).
 */
export function parseInspectMeta(inspectJson: string, pane: string): PaneMeta | null {
  const target = parsePaneId(pane);
  const data = parseJson(inspectJson);
  if (target === null || !isObject(data)) return null;

  let blockState: "live" | "exited" | null = null;
  for (const block of blocksOf(data)) if (block.id === target) blockState = blockStatus(block);

  for (const entry of list(data.panes)) {
    if (!isObject(entry) || entry.pane !== target) continue;
    const exited = (entry.exited !== null && entry.exited !== undefined) || blockState === "exited";
    const working: Working = entry.working === true ? "true" : entry.working === false ? "false" : "unknown";
    const sessionFile = typeof entry.omp_session_file === "string" ? entry.omp_session_file : "";
    return { status: exited ? "exited" : "live", working, sessionFile };
  }
  if (blockState !== null) return { status: blockState, working: "unknown", sessionFile: "" };
  return { status: "missing", working: "unknown", sessionFile: "" };
}

const basename = (value: string): string => value.slice(value.lastIndexOf("/") + 1);
const SHELL_NAMES = new Set(["zsh", "bash", "sh", "fish", "-zsh", "-bash"]);

/** `tern process --json` → what runs in the pane's foreground. */
export function foregroundKindFromProcess(processJson: string): ForegroundKind {
  const data = parseJson(processJson);
  if (!isObject(data)) return "unknown";
  const fg = data.foreground ?? {};
  if (!isObject(fg)) return "unknown";
  const name = basename(String(fg.name ?? "")).toLowerCase();
  const argv = list(fg.argv).map(String);
  const arg0 = argv.length > 0 ? basename(argv[0]).toLowerCase() : "";
  const joined = argv.join(" ").toLowerCase();
  if (
    name === "omp" ||
    /^omp(-.+)?$/.test(arg0) ||
    joined.includes("/omp/") ||
    (argv.length > 0 && argv[0].toLowerCase().includes("/omp/versions/"))
  ) {
    return "omp";
  }
  if (SHELL_NAMES.has(name)) return "shell";
  if (name) return "other";
  return "unknown";
}
