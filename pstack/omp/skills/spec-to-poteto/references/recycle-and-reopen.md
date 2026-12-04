# Verify, recycle, or reopen

Without `<name>`: list the worktrees under `worktrees/` (flag stray folders that are not worktrees), each with its pane, whether it is idle, and its commits ahead of its base (`git config branch.<branch>.poteto-base`, else the main checkout's branch). Ask which one.

Take `wt_branch` from the worktree, and `base` from `branch.<wt_branch>.poteto-base`, else the main checkout's branch.

## Verify (`核验`)

The watchdog runs this when the worker finishes; the user may run it too. It reads only: it never merges, cleans, or closes. A failed gate stops it and reports which one.

1. **Idle.** The pane shows no `Working…`, `Running`, or `Thinking…`, and no open picker. OMP prints no prompt when idle; the turn footer `· <time> · <tok> · $<cost> this turn` means the turn finished. On `Waiting for your answer…`, relay the last `ask` call from the worktree's newest session `.jsonl` in `~/.omp/agent/sessions/` and stop.
2. **Done.** The worker's final reply verifies every done item in the document (`什么算完成`; `D` in older documents) with its proof (`证据`; `E`) and leaves nothing unfinished or failing.
3. **Committed.** `git -C worktrees/<name> status --porcelain` lists nothing beyond the rule files the launch copied in (`.omp/RULES.md`, `AGENTS.md`, `CLAUDE.md`, `docs/agents/`). If `git diff --stat "$base..$wt_branch"` shows large binaries, `.artifacts/` dumps, or paths `AGENTS.md` forbids, report them.
4. **Report and wait.** Each done item in the document's own words with its proof and where the proof is, `git log --oneline "$base..$wt_branch"`, `git diff --stat "$base..$wt_branch"`, and every gate that failed. End with: `回复「可以合并」我就合进 <base>、关标签并删工作树；要改就直接说。` Then stop. The window and worktree stay as they are until the user answers.

## Recycle (`回收` / `可以合并`)

Only the user's own `回收` or `可以合并` authorizes the merge and the cleanup. When the request carries a `[poteto-watch:` tag, it came from the watchdog: run Verify instead. A failed gate stops the recycle and leaves the window as it is.

1. **Still done.** Gates 1 and 2 of Verify again: the window may have changed since.
2. **Clean.** In the worktree, undo the launch sync: for each file `git ls-files -v` marks `S`, run `git update-index --no-skip-worktree` and `git checkout --`; delete the copied rule files that are untracked in main (`.omp/RULES.md`, `AGENTS.md`, `CLAUDE.md`, `docs/agents/`). `git -C worktrees/<name> status --porcelain` must then be empty. If `git diff --stat "$base..$wt_branch"` shows large binaries, `.artifacts/` dumps, or paths `AGENTS.md` forbids, report them and stop.
3. **Keep the proof.** `git worktree remove` deletes ignored files. When the worker left screenshots or recordings inside the worktree, copy them first into the `<name>-artifacts/` folder its instruction named, next to the document.
4. **Merge.**
   - PR/MR mode: the worker pushed and opened it. Confirm the URL and skip the merge.
   - Nothing ahead, or `git cherry "$base" "$wt_branch"` shows every commit landed: skip and say why.
   - A repo rule against merging (`AGENTS.md`, `.standalone-branch`): follow it.
   - Otherwise, with the main checkout on `$base` (ask before switching), use the merge procedure `AGENTS.md` names, or `git merge --no-ff --no-edit "$wt_branch"`. On conflict, run `git merge --abort`, report the files, and stop. Leave unrelated uncommitted and `skip-worktree` files in main alone; when git refuses because of them, report and stop.
5. **Close.** Stop any running watchdog first (`bun "<skill dir>/scripts/watch-worktree.ts" --stop --name "<name>"`) so closing the pane never triggers a stale alert. Run `tern close "$s"` and confirm in `tern ls --json`. Run `git worktree remove worktrees/<name>`, with `--force` only when tracked state was clean and only ignored leftovers remain. Keep the branch and the session `.jsonl`.
6. Report the merge SHA, the merged commits, the proof's path, follow-ups the worker noted, and that the tab and worktree are gone.

## Reopen (`重开`)

Restart OMP in the same tab on the same session, to load updated extensions or skills or to unstick the UI.

1. Confirm the window is idle, then stop the existing watchdog (`bun "<skill dir>/scripts/watch-worktree.ts" --stop --name "<name>"`) so `/exit` does not fire a false alert.
2. Send `/exit` and `enter`. Poll the pane every 3 seconds, up to 30, until OMP prints `omp --resume <id>`. If the pane closed, open a login-shell tab at `worktrees/<name>` with `bash "<skill dir>/scripts/tern-open"`.
3. Send `omp --resume <id>` (`omp --profile=<p> --resume <id>` when the session runs under profile `<p>`; `-c` instead of `--resume <id>` when no id printed), adding `--config ~/.omp/agent/exec-window.yml` when that file exists, as the launch did, and `enter`.
4. Capture the pane, confirm the earlier conversation shows, reattach the watchdog (`bun "<skill dir>/scripts/watch-worktree.ts" --detach --name "<name>" --worker-pane "$s" --main-pane "$TERN_PANE" --worktree "<abs worktree>" --repo "<abs repo>"`), and report the pane id, state, `WATCH_PID`, and `WATCH_LOG`.
