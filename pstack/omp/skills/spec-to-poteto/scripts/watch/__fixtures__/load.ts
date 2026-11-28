// Test helpers: fixture loading and a scriptable fake Tern client.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PaneMeta, TernClient } from "../types";

export const fixturePath = (name: string): string => join(import.meta.dir, name);
export const fixture = (name: string): string => readFileSync(fixturePath(name), "utf8");

export const LIVE: PaneMeta = { status: "live", working: "false", sessionFile: "" };

export interface FakeTernSpec {
  meta?: PaneMeta | (() => PaneMeta);
  foreground?: "omp" | "shell" | "other" | "unknown";
  /** Screen text, null for a failed capture, or a function for sequences. */
  screen?: string | null | (() => string | null);
  waitCode?: number | (() => number);
}

export interface FakeTern extends TernClient {
  calls: string[];
  sent: Array<{ pane: string; mode: string; text: string }>;
}

export function fakeTern(spec: FakeTernSpec = {}): FakeTern {
  const calls: string[] = [];
  const sent: FakeTern["sent"] = [];
  const pick = <T>(value: T | (() => T)): T => (typeof value === "function" ? (value as () => T)() : value);
  return {
    calls,
    sent,
    async inspectMeta(pane) {
      calls.push(`meta:${pane}`);
      return pick(spec.meta ?? LIVE) as PaneMeta;
    },
    async foregroundKind(pane) {
      calls.push(`fg:${pane}`);
      return spec.foreground ?? "omp";
    },
    async capture(pane) {
      calls.push(`capture:${pane}`);
      const screen = spec.screen === undefined ? "" : pick(spec.screen);
      return screen;
    },
    async send(pane, mode, text) {
      calls.push(`send:${pane}:${mode}`);
      sent.push({ pane, mode, text });
    },
    async waitExit(pane) {
      calls.push(`wait:${pane}`);
      return pick(spec.waitCode ?? 124);
    },
  };
}
