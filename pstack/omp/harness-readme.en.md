# pstack for OMP — Skills & Agents Handbook

English | [日本語](README.ja.md) | [中文](README.zh-CN.md) · [Overview & Install](../../pstack/omp/README.md)

This file is auto-generated. Do not edit it directly. Edit `pstack/omp/harness-readme.en.md` (and `summaries-en.json`), then run `node pstack/omp/bin/generate-omp-tree.mjs` and commit. OMP loads this tree through `~/.omp/agent/config.yml`: `extensions` points to this directory (extension + subagents), and `skills.customDirectories` points to `skills/`.

pstack is Lauren Tan's (poteto) engineering workflow originally written for Cursor (`pstack/` in `github.com/cursor/plugins`). This directory is its OMP runtime tree with every upstream skill body untouched byte-for-byte. The generator only adds five things: a one-line pointer to the OMP adapter at the top of each skill, renames for two colliding skills, Chinese UI summaries for OMP's pickers, role-based subagents generated from the adapter's Models table, and optional bundled skills from `pstack/omp/skills/`.

## Getting Started

1. Run `/skill:setup-pstack` first. It reads your local `omp models` list and walks you through configuring all 18 role agents (you can adjust any seat anytime in `/agents`).

2. Run `/poteto-mode` to turn the mode on for the whole session (`/poteto-mode off` turns it off).

3. Once enabled, just describe your task. The matching playbook picks which skills and subagents to invoke—you don't need to script skill order unless you want to override a default.

4. Not sure which skill to use? Run `/skill:poteto-help <your question>`.

5. Invoke other skills with `/skill:<name>`. Upstream `tdd` and `teach` are renamed to `pstack-tdd` and `pstack-teach` so Matt Pocock's skills keep the bare names.

6. Every skill except `setup-pstack` is set to manual invocation only (`disable-model-invocation: true`), so models won't auto-trigger them by topic and they won't crowd the default skill list. That is intentional.

Good everyday habits: `/skill:recall` + `/skill:sharpen` before starting, `/skill:reflect` after finishing, and `/skill:correct` whenever the same mistake happens twice.

## Mode Controls & Pause-List Safety Gate

1. **Status badge:** While `poteto-mode` is on, the bottom status bar shows `poteto-mode`. Switching sessions, branching, or resuming restores the flag per session branch automatically.

2. **Shortcut `Option+Shift+O` (`Alt+Shift+O` on Linux/Windows):** Toggles `poteto-mode` without spending a turn. Turning it on attaches the skill to your next message; turning it off is equivalent to `/poteto-mode off`. (`Option+Shift+P` / `Alt+Shift+P` is reserved by OMP's built-in plan mode.)

3. **Startup flag `omp --poteto`:** Starts a new or resumed (`--resume`) window with `poteto-mode` enabled, identical to pressing the shortcut.

4. **Follow-up queuing while busy:** Running `/poteto-mode <task>` mid-turn queues the task behind the active turn and attaches the skill when that turn starts—never interrupting the running turn or creating an empty attachment-only turn. When idle, it sends immediately.

5. **Pause-list safety gate:** Upstream `poteto-mode` requires pausing before irreversible operations. Commands with fixed CLI shapes are intercepted directly in the `bash` tool layer (loaded from the same entry point as `/poteto-mode`, so any gate load error fails `/poteto-mode` too and is caught immediately by checks):
   - Force-pushes (`-f`, `--force`, `--force-with-lease`, `+branch`, `:` or `+:`, `--all` / `--mirror` with force) to protected branches (`main`, `master`, `trunk`, and the remote default branch).
   - Bare `git push` commands are resolved using git's actual target (`remote.<name>.push`, then `push.default`, with remote resolved via `branch.<current>.pushRemote` → `remote.pushDefault` → `branch.<current>.remote`). Refspecs with `+` count as force-pushes.
   - Deleting protected remote branches (`git push origin :main`, `--delete`, `-d`) and `gh repo delete`.
   - Fail-closed when unverified: if the remote default branch (`refs/remotes/<remote>/HEAD`) is unset, git lookup times out (3 s budget per tool call), or push targets can't be resolved, every force-push and delete pauses for confirmation.
   - `git push --dry-run` (`-n`) never writes remotely and is allowed; here-doc (`<<EOF`) bodies are treated as data, not commands.
   - Interactive main windows prompt with the command and reason (approving allows that single call); subagents and headless windows are always blocked and return `BLOCKED`.
   - Active only inside pstack scope (a window with `poteto-mode` on, a manually attached pstack skill, or a pstack subagent). Regular sessions are untouched.
   - Boundary: production deploys, business data deletion, and external messages have no fixed CLI signature and still rely on pstack's prompt rules; `cd dir && git push`, git aliases, and shell variables are not statically expanded.

## All Skills

{{skills}}

## Subagent Roles

Upstream pstack passes a model per `Task` call. OMP binds models to agent names by default (`task.perCallModel` off), so each row in the adapter's Models table becomes its own OMP agent. Role agents inherit from their upstream base definition (`poteto-agent`, `poteto-task`, `poteto-readonly`, or `comment-sicko`), while `poteto-independent-reviewer` carries its own full review definition.

Run `/skill:setup-pstack` to configure all 18 role agents from `omp models`, or tweak any seat in `/agents` (stored under `task.agentModelOverrides` in `~/.omp/agent/config.yml`). Unconfigured helper agents inherit the calling session's model.

{{agents}}

## Bundled Optional Skill: poteto-grill

Included in this repository outside upstream pstack (source in `pstack/omp/skills/poteto-grill/`). If you only want pure upstream pstack, add `poteto-grill` to `skills.ignoredSkills` or simply never invoke it.

pstack workflows are thorough and long-running—starting from a fuzzy idea invites the AI to fill gaps on its own and drift off course. `poteto-grill` talks through the idea up front and turns it into a crisp execution brief aligned with Lauren's workflow before `/poteto-mode` starts.

1. Run `/skill:poteto-grill <idea>` at the start or partway through a conversation.

2. Walks five modules in order: Goal, Done criteria, Evidence, Clues, and Constraints. Forward facts are captured as they come up; later changes backtrack earlier modules. Modules already settled by prior messages or an architecture/multi-model deep dive roll straight through without rubber-stamp questions.

3. While the goal is still rough, it diverges first—offering angles, running quick lookups or small prototypes—before converging on one clear goal.

4. Every turn that stops to ask has three parts: current module, its read and take, and questions only when a real fork exists (at most 5 numbered questions with recommendations, only asking choices that genuinely lead to different outcomes).

5. When you ask it to check something, it verifies directly against code and data rather than handing you guesses. If a local patch creates contradictions, it flags the contradiction and suggests pausing for architecture design.

6. Evidence and clues already stated in chat are kept as-is. If no verification format was stated, it proposes 2–4 fitting kinds with a recommendation. Every done item gets its own proof, and anything that cannot be proven this round is called out; clues stick strictly to facts you shared and lookups you requested (otherwise `没有` / none).

7. You decide *what* (outcome, done bar, proof, red lines); *how* is left to `/poteto-mode`. `poteto-grill` neither asks you technical questions nor settles them in the brief, and only digs into one when the answer changes what you get, then tells you the outcome in plain words. Chat replies stay in plain language with inline SVG for UI and Mermaid for flows.

8. Architecture design and multi-model deep dives run only when you ask for them:
   - Architecture runs upstream `architect` (escalating to `arena` when large or contested; inside `poteto-grill`, multiple candidates are scored and synthesized directly by the main session unless you ask for a separate judge).
   - Multi-model supports both "think it over" (the three read-only seats `poteto-reviewer-claude`, `poteto-reviewer-gpt`, `poteto-reviewer-gemini` respond independently and are shown separately) and "review" (all three hunt for flaws backed by code, data, or your quotes, without editing until you agree).

9. Once all five modules are settled, it writes the opening brief for `/poteto-mode` in plain language and your own words, with each done item followed by the proof you will see. Exact paths and version numbers live only in a closing clue-detail block that adds no requirements. The brief is saved to `local://<name>.md` with its absolute path printed, keeping the repo free of stray spec or ADR files.

10. Before handoff, it archives your verbatim messages and runs `poteto-grill-critic` to catch dropped requirements, intent drift, internal contradictions, or technical lines you could not read. It then shows you the brief itself, with confirmation and launch combined into one closing line: say yes and it immediately hands off to `spec-to-poteto` in an isolated worktree tab (unless you ask to run in the current window or open a PR/MR).

11. If upstream ever adds a skill named `poteto-grill`, the generator fails loudly instead of silently overwriting it.

## Bundled Optional Skill: spec-to-poteto

Included in this repository outside upstream pstack (source in `pstack/omp/skills/spec-to-poteto/`); requires the Tern terminal. Runs a confirmed brief inside a dedicated git worktree (`worktrees/<name>`) and Tern tab running `/poteto-mode`, backed by a zero-token watchdog for auto-wake, verification, and reopen; merging into the base branch waits for you to say `可以合并`. Also handy for triggering and monitoring runs from external bots via CLI.

| Command | Action |
|---|---|
| `/skill:spec-to-poteto <abs path> [extra notes]` | Create worktree, sync local rule files, open Tern tab running `/poteto-mode`, attach zero-token watchdog |
| `/skill:spec-to-poteto 核验 [name]` | Check the finished window, its commits, and its evidence, report, and stop without merging |
| `/skill:spec-to-poteto 回收 [name]` (or `可以合并`) | Only after you say so: merge into the recorded base branch, stop watchdog, close tab, remove worktree |
| `/skill:spec-to-poteto 重开 [name]` | Exit OMP in that tab and `--resume` the same session (for reloading updated extensions or unsticking UI) |

Omitting `[name]` on verify, recycle, or reopen lists active worktrees with branch, status, and commits ahead so you can pick one.

1. **Open:** Derives the task name from the brief filename, ensures `/worktrees/` is gitignored, records the base branch (`branch.<name>.poteto-base`), syncs local excluded/`skip-worktree` rule files, opens a Tern tab with the matching OMP profile launcher to send `/poteto-mode` (layering `~/.omp/agent/exec-window.yml` with `--config` when it exists, for settings meant only for execution windows), and attaches a detached zero-token watchdog (`<git-common-dir>/poteto-watch/<name>.{pid,log}`). When the worker finishes, the watchdog wakes the main pane to verify; when it asks a question or exits, it wakes the main pane to tell you. Commits stay local by default for recycle, with screenshots/recordings saved to `<name>-artifacts/` beside the brief (pushing/opening a PR or MR only when requested). Pass `--no-watch` to disable the watchdog.

2. **Verify:** Checks that the tab is idle, every done criterion is verified with evidence, and the work is committed with no stray large files; lists the commits, the diff stat, and the proof, then stops and waits for you to say `可以合并`. It never merges or closes anything.

3. **Recycle** (only on your `回收` or `可以合并`): Re-checks idle and done, removes the synced rule files, copies any artifacts left in the worktree to `<name>-artifacts/`, merges per the recorded base branch and repo rules, then stops the watchdog, closes the tab, and removes the worktree. Subagents merging back into the window's own branch are not gated.

4. **Reopen:** Confirms idle, stops the old watchdog, sends `/exit`, relaunches with `--resume` using the same profile launcher, and reattaches the watchdog.

5. If upstream ever adds a skill named `spec-to-poteto`, the generator fails loudly instead of silently overwriting it.

## Updating & Maintainer Auto-Sync (Optional, macOS)

If you cloned the standalone `pstack-omp` repository, simply run `git pull` to receive verified upstream and adapter updates. Maintainers tracking `cursor/plugins` directly can schedule `pstack/omp/bin/watch-upstream` (auto-spawns an isolated worktree + Tern OMP `poteto-mode` session, then runs `finalize-pstack-sync` and `publish-standalone`) or the lightweight daily `pstack/omp/bin/update-pstack` via macOS launchd (logs under `~/.omp/agent/logs/`):

1. Fetches upstream, merges and regenerates in a temporary worktree, and boots a real OMP RPC load check (checking stderr so any extension load failure aborts the run). Fast-forwards the everyday checkout only on a full pass; failures leave your everyday tree untouched and send a macOS notification.

2. If `skills.includeSkills` is empty, all skills are visible automatically. If you use an allowlist, new upstream skills are appended automatically (skills missing Chinese summaries keep their English description and are listed in the notification).

3. Scans `default` and every profile under `~/.omp/profiles/` whose `extensions` points to this repo, reporting unconfigured role agents and newly added or retired upstream role lines; only `default`'s allowlist is modified.

4. Targets the checkout holding the script (resolved via `realpath`, so symlinked paths hit the real repo), overridable via `PSTACK_REPO`. Every internal `omp` call passes `--profile=default` explicitly so manual runs from a named profile never touch that profile.

5. `pstack-check load` checks all profiles pointing to this repo by default; narrow with `--profile <name>` or `PSTACK_PROFILES=a,b`. If no profile points to this repo, it exits non-zero as unverified.

6. If the everyday checkout has uncommitted local edits, `pstack/omp/bin/adopt-local-edits` commits them cleanly before updating (covering only `pstack/omp/`, `pstack/docs/harness/omp.md`, and `harness/pstack-omp/`, followed by regeneration and content checks). If any upstream file was touched, that day's run skips and notifies you with the file list.
