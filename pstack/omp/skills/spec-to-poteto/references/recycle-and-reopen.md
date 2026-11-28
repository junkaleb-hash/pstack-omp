# Recycle or reopen

Without `<name>`: list the worktrees under `worktrees/` (flag stray folders that are not worktrees), each with its pane, whether it is idle, and its commits ahead of its base (`git config branch.<branch>.poteto-base`, else the main checkout's branch). Ask which one.

## Recycle (`回收`)

`回收` authorizes the merge and the cleanup (whether invoked by the user or triggered automatically by `watch-worktree.ts` after the worker finishes). A failed gate stops the recycle and leaves the window as it is.

1. **Idle.** The pane shows no `Working…`, `Running`, or `Thinking…`, and no open picker. OMP prints no prompt when idle; the turn footer `· <time> · <tok> · $<cost> this turn` means the turn finished. On `Waiting for your answer…`, relay the last `ask` call from the worktree's newest session `.jsonl` in `~/.omp/agent/sessions/` and stop.
2. **Done.** The worker's final reply verifies every `D` with its `E` and leaves nothing unfinished or failing.
3. **Clean.** In the worktree, undo the launch sync: for each file `git ls-files -v` marks `S`, run `git update-index --no-skip-worktree` and `git checkout --`; delete the copied rule files that are untracked in main (`.omp/RULES.md`, `AGENTS.md`, `CLAUDE.md`, `docs/agents/`). `git -C worktrees/<name> status --porcelain` must then be empty. Take `wt_branch` from the worktree, and `base` from `branch.<wt_branch>.poteto-base`, else the main checkout's branch. If `git diff --stat "$base..$wt_branch"` shows large binaries, `.artifacts/` dumps, or paths `AGENTS.md` forbids, report them and stop.
4. **Keep the proof.** `git worktree remove` deletes ignored files. When the worker left screenshots or recordings inside the worktree, copy them first into the `<name>-artifacts/` folder its instruction named, next to the document.
5. **Merge.**
   - PR/MR mode: the worker pushed and opened it. Confirm the URL and skip the merge.
   - Nothing ahead, or `git cherry "$base" "$wt_branch"` shows every commit landed: skip and say why.
   - A repo rule against merging (`AGENTS.md`, `.standalone-branch`): follow it.
   - Otherwise, with the main checkout on `$base` (ask before switching), use the merge procedure `AGENTS.md` names, or `git merge --no-ff --no-edit "$wt_branch"`. On conflict, run `git merge --abort`, report the files, and stop. Leave unrelated uncommitted and `skip-worktree` files in main alone; when git refuses because of them, report and stop.
6. **Close.** Stop any running watchdog first (`bun "<skill dir>/scripts/watch-worktree.ts" --stop --name "<name>"`) so closing the pane never triggers a stale alert. Run `tern close "$s"` and confirm in `tern ls --json`. Run `git worktree remove worktrees/<name>`, with `--force` only when tracked state was clean and only ignored leftovers remain. Keep the branch and the session `.jsonl`.
7. Report the merge SHA, the merged commits, the proof's path, follow-ups the worker noted, and that the tab and worktree are gone.

## Reopen (`重开`)

Restart OMP in the same tab on the same session, to load updated extensions or skills or to unstick the UI.

1. Confirm the window is idle, then stop the existing watchdog (`bun "<skill dir>/scripts/watch-worktree.ts" --stop --name "<name>"`) so `/exit` does not fire a false alert.
2. Send `/exit` and `enter`. Poll the pane every 3 seconds, up to 30, until OMP prints `omp --resume <id>`. If the pane closed, open a login-shell tab at `worktrees/<name>` with `bash "<skill dir>/scripts/tern-open"`.
3. Send `omp --resume <id>` (`omp --profile=<p> --resume <id>` when the session runs under profile `<p>`; `-c` instead of `--resume <id>` when no id printed) and `enter`.
4. Capture the pane, confirm the earlier conversation shows, reattach the watchdog (`bun "<skill dir>/scripts/watch-worktree.ts" --detach --name "<name>" --worker-pane "$s" --main-pane "$TERN_PANE" --worktree "<abs worktree>" --repo "<abs repo>"`), and report the pane id, state, `WATCH_PID`, and `WATCH_LOG`.
