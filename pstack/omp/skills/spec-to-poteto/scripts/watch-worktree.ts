#!/usr/bin/env bun
// Zero-token detached Tern + OMP-session watchdog for a spec-to-poteto worktree pane.
// Monitors a worker pane until it finishes, asks a question, or exits, then wakes the main pane
// to verify the finished work and wait for the user's go-ahead to merge (or relay the question / report the failure).
// Never calls a model.
//
// Usage:
//   bun watch-worktree.ts [--detach] --name <slug> --worker-pane <id> --main-pane <id> \
//     --worktree <abs-path> [--repo <abs-path>] [--main-jsonl <abs-path>] \
//     [--poll <sec>] [--confirm <n>] [--settle <sec>] [--started-at <epoch>] \
//     [--main-wait-max <n>] [--main-wait-step <sec>] [--startup-grace <sec>]
//   bun watch-worktree.ts --stop --name <slug> [--repo <abs-path>]
//   bun watch-worktree.ts --check-once --worker-pane <id> --worktree <abs-path> [--started-at <epoch>]
import { defaultContext, runCli } from "./watch/run";

process.exit(await runCli(process.argv.slice(2), defaultContext(Bun.main)));
