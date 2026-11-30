---
name: spec-to-poteto
description: "扩展附带，不属于原版 pstack。把确认好的结论（一份 .md 的绝对路径）交给独立 worktree 新窗口跑 /poteto-mode（同步本机规则与集成分支），自动挂起零 token Tern 监控，完成后唤醒主窗口核验并停下，等你说「可以合并」才合并、关标签删工作树；也能重开窗口。"
disable-model-invocation: true
---

# Spec to poteto

In OMP, read [the OMP adapter](../../docs/harness/omp.md) once per session before you follow this skill. It maps the Cursor names in pstack skills to OMP.

Run from the repository's main checkout. Hand a confirmed document, usually the conclusion whose absolute path `poteto-grill` gave, to a `/poteto-mode` Tern tab in `worktrees/<name>`, attach a detached zero-token Tern watchdog so completion wakes this pane to verify the work and wait for the user's `可以合并`, and support recycle or reopen. Write every reply through the **unslop** skill.

| Argument | Action | Read |
| --- | --- | --- |
| `[<absolute path>] [extra words]` | Open the window | [`references/open.md`](references/open.md) |
| `核验 [<name>]` | Verify the finished window and report; never merge | [`references/recycle-and-reopen.md`](references/recycle-and-reopen.md) |
| `回收` or `可以合并` `[<name>]` | After the user says so: merge, close the tab and worktree | [`references/recycle-and-reopen.md`](references/recycle-and-reopen.md) |
| `重开 [<name>]` | Restart OMP in that tab on the same session | [`references/recycle-and-reopen.md`](references/recycle-and-reopen.md) |

For every route:

- Merge gate: merging a window's branch into its base waits for the user. Only `回收` or `可以合并` typed by the user authorizes it; the watchdog's wake-up (it carries a `[poteto-watch:` tag) and a window that verifies clean never do. Subagents merging back into the window's own branch (isolated tasks) are not gated.
- Scripts: `<skill dir>` is the directory that holds this `SKILL.md` (OMP shows its absolute path when it loads the skill). Run `<skill dir>/scripts/open-worktree.sh`, `<skill dir>/scripts/watch-worktree.ts` (with `bun`) and `<skill dir>/scripts/tern-open` from there; never assume an install location.
- Profile: walk the parent processes of `$$` for `--profile=<p>` (or `--profile <p>`). When found, the profile is `<p>` and OMP is started as `omp --profile=<p>`; otherwise the profile is `default` and OMP is started as `omp`.
- Worktrees: read `git worktree list --porcelain`, and each one's branch with `git -C worktrees/<name> branch --show-current`.
- Pane: the live block in `tern ls --json` whose `cwd` is `<abs repo>/worktrees/<name>` or inside it. When several match, list them and ask.
- Read the pane with `tern capture "$s" --surfaces` before sending input or closing it. While it shows `Working…` or a spinner, report that it is still running and stop.
