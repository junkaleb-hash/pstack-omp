# Open a worktree window

1. Take the document's absolute path from the argument; without one, take the conclusion confirmed in this conversation. `<name>` is its file name without `.md`, or its folder's name when the file is `spec.md`. Tab label: the first heading up to `：` or `:`, or a 2 to 4 character Chinese label you state.
2. Compose `<instruction>` from three parts:
   - `/poteto-mode <absolute path> 在当前窗口、当前分支按这份文档做：「什么算完成」逐条实测并交出文档写明的证据（截图、录屏存到文档旁边的 <name>-artifacts/），严守「限制」。`
   - `不开 PR、不推送远端：本地提交，等主窗口回收。` When the user asked for a PR/MR or passed `pr` / `mr`, use `最后按仓库规则推送分支并向 <base> 创建 MR/PR。` instead, with `<base>` the main checkout's current branch.
   - The user's extra words, verbatim.

   Unless `poteto-grill`'s closing question already settled "开窗", show `<instruction>` first: "好" sends it, anything else amends it.
3. Launch in one `bash` call. The script ignores `/worktrees/`, creates the worktree and branch, records the base branch, syncs local rule files, opens the tab with OMP running `<instruction>` (adding `--config ~/.omp/agent/exec-window.yml` when that file exists, so settings meant only for execution windows apply there), and starts a detached zero-token Tern watchdog (`watch-worktree.ts`, run with `bun`, PID/log under `<git-common-dir>/poteto-watch/<name>.{pid,log}`) that wakes this main pane to run `/skill:spec-to-poteto 核验 <name>` once the worker finishes; that verifies and reports, then waits for the user's `可以合并` before any merge (pass `--no-watch` only when the user explicitly opts out).

   ```bash
   "<skill dir>/scripts/open-worktree.sh" \
     --name "<name>" --label "<label>" --profile "<default|profile name>" -- '<instruction>'
   ```

   When it reports that `worktrees/<name>` or branch `<name>` exists, ask whether to reopen it or pick another name.
4. Report the script's `PANE`, `WORKTREE`, `BRANCH`, `BASE`, `SYNCED`, `EXEC_CONFIG`, `WATCH_PID`, and `WATCH_LOG`, plus the instruction sent. Stop without polling: the detached watchdog will wake this pane when the worker finishes, asks a question, or exits.
