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

### Entry & Setup

| Command | Summary |
|---|---|
| `/poteto-mode` | poteto's agent style for concise, detailed responses, deliberate subagents, unslopped prose, simple code, and verified work. Use for poteto, /poteto-mode, or requests to work in this style. |
| `/skill:poteto-help` | Guides users through pstack setup, /poteto-mode, and picking the skill, playbook, or principle for a task. Type /poteto-help with a question. |
| `/skill:setup-pstack` | Detect available models via `omp models` and configure all 18 role agents in `task.agentModelOverrides` (the `/agents` settings in `config.yml`). |

### Understanding Code & Context

| Command | Summary |
|---|---|
| `/skill:how` | Explain how code works: subsystem architecture, runtime flow, and placement/layering via one read-only subagent. Manual only (`poteto-mode` stopped auto-routing to `how` in 0.15.41; still used by `pstack-teach` and optionally `poteto-grill`). Use `why` for motivation. |
| `/skill:why` | Use for 'why does X work this way', 'why we picked Y', design rationale, regressions, postmortems, or data-backed thresholds. Returns a cited read on decisions and tradeoffs. Use how for runtime behavior. |
| `/skill:pstack-teach` | Explain a body of work plainly by running `how` and `why` and weaving both into one explanation. Renamed to `/skill:pstack-teach` in OMP so Matt Pocock's `teach` keeps the bare name. |
| `/skill:recall` | Reconstruct your recent working context from your own chat history, live state, and the shared record (user reports, prior fixes, incidents), then hand back a tight current-state brief. Use for 'recall my work on X', 'catch me up', 'what have I been working on', 'where did I leave off', before starting or resuming work. |

### Thinking Before Coding

| Command | Summary |
|---|---|
| `/skill:poteto-grill` | Bundled extension (not upstream pstack). Clarifies a rough idea through five modules (Goal, Done criteria, Evidence, Clues, Constraints), checks for drift with `poteto-grill-critic`, and writes a plain-language opening brief for `/poteto-mode` that pairs each done item with the proof you will see. |
| `/skill:spec-to-poteto` | Bundled extension (not upstream pstack; requires Tern). Launches a confirmed brief in an isolated git worktree and Tern tab running `/poteto-mode`, attaches a zero-token watchdog that wakes the main pane to verify the finished work, merges and cleans up only when you say so, and can reopen the tab. |
| `/skill:sharpen` | Make a task deeper, not bigger, then rewrite the prompt. Use for /sharpen. |
| `/skill:reframe` | Teach the expert words for what the operator is building, borrow words from neighboring fields that solved the same problem, then rewrite their description with them. Use for /reframe. |
| `/skill:in-your-own-words` | Restate in your own words what you think the user's goals are and what problem they're trying to solve. Use for /in-your-own-words. |
| `/skill:architect` | Sketch types, signatures, and module structure before code, then stay in the loop while implementation fills in. Use for /architect, 'architect this', 'design this', or non-trivial work where jumping to code would lock in the wrong shape. |
| `/skill:figure-it-out` | Design an auditable playbook when no narrower one fits: a large migration, an ambitious multi-part change, or work a human reviews after stepping away. Scales rigor to the task, runs a hypothesis loop, and logs decisions. Use for /figure-it-out or 'figure it out'. |

### Multi-Model Collaboration

| Command | Summary |
|---|---|
| `/skill:arena` | Spawn N parallel candidates at the same task, pick a base, graft the strongest parts of the losers into it. Use for /arena, 'arena this', 'throw it in the arena', or when one attempt at a non-trivial artifact would lock in the wrong shape. |
| `/skill:interrogate` | Use for "interrogate", "adversarial review", "multi-model review", "challenge this", "stress test this code", "find blind spots", or "tear this apart". Adversaries try to break a change or design, and only findings proven by a run survive. |
| `/skill:swarm` | Fan out N parallel workers, drain them, and return one report. Use for /swarm, 'swarm this', or parallel coverage, races, gauntlets, and exploration. |

### Coding, Testing & Verification

| Command | Summary |
|---|---|
| `/skill:pstack-tdd` | Write a failing test first, then fix. Renamed to `/skill:pstack-tdd` in OMP so Matt Pocock's `tdd` keeps the bare name. |
| `/skill:blast-radius` | Find what a change could break somewhere else before it ships, beyond the diff, and prove the one fact it's safe because of by running real code instead of writing it up. Use for 'blast radius of X', 'what could this break', or reviewing a small diff you don't trust. |
| `/skill:benchmark-checklist` | Vet a perf measurement (limiter, tuning, limits, errors, repeatability, relevance, and whether the work happened) before you report or act on it. Use when you run a benchmark or report a speedup or regression you measured. |
| `/skill:create-verification-skill` | Generate a project-local verification skill that drives your app the way a user does — any language, framework, or platform. Use for /create-verification-skill, "make a control skill for this repo", or when a project has no scripted way to prove UI/CLI/service behavior. |
| `/skill:maintain-verification-skill` | Periodic pass that keeps a project's verification skill and feature map honest: parallel source readers per feature, one live session driving every feature, at most one PR of proven corrections. Use for /maintain-verification-skill or "audit the verify skill". |
| `/skill:create-formal-verification-skill` | Generate a project-local skill that formally verifies the code where a bug costs the most and tests reach the least, in any language, with whichever verification tool fits. Use for /create-formal-verification-skill, "model-check this race", "prove this invariant", or when concurrency, retries, state machines, parsers, or unsafe code need more than tests. |
| `/skill:maintain-formal-verification-skill` | Bring a project's formal verification back in line with the code after the code changes: find the commits that touched verified code, update the model, harness, or properties to describe the code as it is now, rerun, and say whether each failure is drift in the verification or a bug in the code. Use for /maintain-formal-verification-skill, "is the model still true to the code", or after merges and refactors that touched verified code without rechecking it. |
| `/skill:statechart` | Check a TLA+ model with TLC or a Lean 4 proof and draw it as Mermaid. Report shortest bug paths for TLA+, and plain-English lemma graphs, proof trees, gaps, failing steps, native code, and custom axioms for Lean 4. Use for /statechart. |
| `/skill:show-me-your-work` | Keep a reviewable decision trail for long-running or unattended work: a TSV log with one row per decision (what, why, evidence, result). Local by default; commit it when a reviewer needs the trail to trust the result. Use for /show-me-your-work, autonomous or multi-phase runs, or work a human reviews after stepping away. |
| `/skill:typescript-best-practices` | TypeScript conventions. Auto-loaded for `.ts`/`.tsx` in Cursor; invoke explicitly in OMP. |
| `/skill:make-bot-ui` | Use when building a custom UI (page, dashboard, buttons) that should wake a Grok Bot over a webhook, when the user must provide a webhook sender key, or when exposing that UI on Tailscale. |

### Writing & Communication

| Command | Summary |
|---|---|
| `/skill:unslop` | Cut AI tells from any writing. |
| `/skill:technical-writing` | Layered technical-writing standard: Diátaxis structure, Google developer style sentences, STE instruction rules, Global English syntax. Use for /technical-writing or when writing or reviewing docs, RFCs, readmes, PR descriptions, or commit messages. |
| `/skill:bro` | Restate the last message in plain human language, with no jargon. |
| `/skill:ketchup` | Catch the user up on what changed in this chat since their last message, in plain words and small visuals. List every item waiting on them with what they need to decide it from the reply alone. Use for /ketchup. |
| `/skill:ketchup-video` | Catch the user up like /ketchup, with a short subtitled video of slides for what happened and the waiting calls as text under it. Use for /ketchup-video. |
| `/skill:no-comments` | Spawn Comment Sicko, fix accepted findings, and offer encodings for claimed constraints. |

### Retrospectives & Continuous Improvement

| Command | Summary |
|---|---|
| `/skill:reflect` | Mine the active transcript for durable learnings and route each to a concrete edit on an existing skill. Use when the user says reflect. |
| `/skill:correct` | Find the mistakes agents keep repeating in this repo and make each one impossible. Try architecture first, then types, then a lint whose error names the fix, then a test, and write docs last. Prove each check fails on a real past mistake. Repeat this each time the operator corrects you. Use for /correct. |
| `/skill:no-prose` | Audit unstructured agent-facing prose, replace enforceable rules with code, types, lints, and tests, and prune remaining text by blinded ablation. Use for /no-prose. |
| `/skill:automate-me` | Use for "automate me", "create/update/refresh my -mode skill", "turn/capture my preferences or working style into a skill", or wanting agents to follow how the user works. Drafts or revises a personal -mode skill via create-skill + unslop, optionally pulling fresh evidence from recent transcripts. |

### Principles (auto-applied in poteto-mode, or invoke directly)

| Command | Summary |
|---|---|
| `/skill:principle-attack-the-premise` | Apply when two or more fixes that share one premise have failed the same gate. Write the premise down and test it directly before you write another fix that assumes it. |
| `/skill:principle-boundary-discipline` | Apply when wiring validation, error handling, or framework adapters. Concentrate guards at system boundaries (CLI, config, network, external APIs); trust internal types and keep business logic in pure functions. |
| `/skill:principle-build-the-lever` | Apply to any non-trivial work, not just bulk work: edits, migrations, analyses, checks. Build the tool that does it or proves it (codemod, script, generator, or a skill your subagents follow) instead of working by hand. The tool is the artifact a reviewer can rerun. |
| `/skill:principle-encode-lessons-in-structure` | Apply when you catch yourself writing the same instruction a second time, or notice a recurring correction. Encode the rule as a lint, metadata flag, runtime check, or script instead of more text. |
| `/skill:principle-exhaust-the-design-space` | Apply when facing a novel UI interaction or architectural decision with no precedent in the codebase. Build 2-3 competing prototypes and compare side by side before committing. |
| `/skill:principle-experience-first` | Apply when product, UX, or feature-scope tradeoffs come up. Choose user delight over implementation convenience; ship fewer polished features over more rough ones. |
| `/skill:principle-explain-the-number` | Apply before you measure, and before you trust, report, or act on a number you measured: a speedup, a regression, a throughput, a latency, or an eval result. Find what limits it, and rule out that it measured something other than the work you think. |
| `/skill:principle-fix-root-causes` | Apply when debugging. Trace each symptom back to the first place the system went wrong and fix it there. A guard is a fix only when the state it handles is legitimate. |
| `/skill:principle-foundational-thinking` | Apply before writing logic: choosing core types and data structures, sequencing scaffold-vs-feature work, asking what concurrent actors share. Get the data structures right so downstream code becomes obvious. |
| `/skill:principle-guard-the-context-window` | Apply when context is filling up: large outputs, long files, repeated reads, fan-out planning. Route bulk to subagents; keep summaries in the main thread, not raw payloads. |
| `/skill:principle-laziness-protocol` | Apply when refactoring, evaluating diff size, or tempted to add abstractions, layers, or signal threading. Bias toward deletion and the smallest change that solves the problem. |
| `/skill:principle-make-operations-idempotent` | Apply when designing commands, lifecycle steps, or processing loops that run amid crashes, restarts, and retries. Converge to the same end state regardless of partial prior runs. |
| `/skill:principle-migrate-callers-then-delete-legacy-apis` | Apply when introducing a new internal API while old callers still exist. Migrate callers and delete the old API in the same wave instead of preserving compatibility layers. |
| `/skill:principle-minimize-reader-load` | Apply when reviewing or shaping code that's hard to trace. Count layers between question and answer, and hidden state in the reader's head; collapse one-caller wrappers and shrink mutable scope. |
| `/skill:principle-model-the-domain` | Apply when writing stateful logic, or when code branches a lot or repeats a shape assumption across files. |
| `/skill:principle-never-block-on-the-human` | Apply when tempted to ask 'should I do X?' on reversible work. |
| `/skill:principle-outcome-oriented-execution` | Apply during planned rewrites and migrations with explicit phase boundaries. Converge on the target architecture; don't preserve smooth intermediate states with throwaway compatibility code. |
| `/skill:principle-prove-it-works` | Apply after completing a task, before declaring done. Verify against the real artifact (run the feature, read the actual value, inspect the diff), not a proxy, self-report, or 'it compiles.' |
| `/skill:principle-redesign-from-first-principles` | Apply when integrating a new requirement into an existing design. |
| `/skill:principle-separate-before-serializing-shared-state` | Apply when concurrent actors might write to the same file, branch, key, or state object. Eliminate the sharing first; serialize structurally only when one shared writer is a real invariant. |
| `/skill:principle-sequence-verifiable-units` | Apply to multi-step work (sweeps, migrations, runs of similar edits) and to how you stack commits and PRs. Break work into small units that each end in a verifiable state, check each before the next, and order delivery so the sequence proves itself to a reviewer. |
| `/skill:principle-subtract-before-you-add` | Apply when sequencing an addition, refactor, or rewrite. Remove dead code, redundant validators, and stub references first, then build on the simpler base. |
| `/skill:principle-test-behavior-not-implementation` | Apply when you write, change, or keep a test. Assert what the code's users can observe, so that the test fails when that behavior breaks and keeps passing when only the internals change. |
| `/skill:principle-type-system-discipline` | Apply when designing types, reviewing a function signature, or writing code in any statically-typed language. Make illegal states unrepresentable, brand semantic primitives, parse external data at boundaries, exhaust variants, derive from authoritative schemas. |

## Subagent Roles

Upstream pstack passes a model per `Task` call. OMP binds models to agent names by default (`task.perCallModel` off), so each row in the adapter's Models table becomes its own OMP agent. Role agents inherit from their upstream base definition (`poteto-agent`, `poteto-task`, `poteto-readonly`, or `comment-sicko`), while `poteto-independent-reviewer` carries its own full review definition.

Run `/skill:setup-pstack` to configure all 18 role agents from `omp models`, or tweak any seat in `/agents` (stored under `task.agentModelOverrides` in `~/.omp/agent/config.yml`). Unconfigured helper agents inherit the calling session's model.

| Agent | Summary |
|---|---|
| `poteto-agent` | Upstream poteto-agent: general coding helper for /poteto-mode when a task fits no specific role; reads poteto-mode before starting. |
| `poteto-task` | Upstream unroled generalPurpose worker with read and write access. |
| `poteto-readonly` | Upstream unroled read-only worker (generalPurpose + readonly) for small checks, comparisons, and fact lookups. Use poteto-independent-reviewer for full diff or branch reviews. |
| `poteto-feature` | Upstream "feature, refactoring" role: builds features, changes behavior, and refactors per the Feature/Refactoring playbooks. |
| `poteto-bug-fix` | Upstream "bug-fix" role: reproduces failures, traces root causes, and fixes bugs per the Bug fix playbook. |
| `poteto-perf-issue` | Upstream "perf-issue" role: profiles, identifies bottlenecks, and fixes performance issues per the Perf issue playbook. |
| `poteto-hillclimb` | Upstream "hillclimb" role: iterates against a target metric and keeps the best verified result. |
| `poteto-judgment` | Upstream "judgment and prose" role: handles judgment calls, design notes, docs, and PR descriptions. |
| `poteto-explorer` | OMP read-only code-exploration seat for manual /skill:how, /skill:pstack-teach (which calls how), and poteto-grill research (poteto-mode stopped auto-routing to how in 0.15.41, and why spawns no subagent). Separate model slot from poteto-readonly and poteto-independent-reviewer. |
| `poteto-runner-claude` | Upstream "arena runners" Claude seat: builds an independent candidate in /arena. |
| `poteto-runner-gpt` | Upstream "arena runners" GPT seat: builds an independent candidate in /arena. |
| `poteto-runner-gemini` | Upstream "arena runners" Gemini seat: builds an independent candidate in /arena. |
| `poteto-reviewer-claude` | Upstream "interrogate reviewers, arena cross-judge pool" Claude seat: adversarial review in /interrogate and cross-vendor judge in /arena. Read-only. |
| `poteto-reviewer-gpt` | Upstream "interrogate reviewers, arena cross-judge pool" GPT seat: adversarial review in /interrogate and cross-vendor judge in /arena. Read-only. |
| `poteto-reviewer-gemini` | Upstream "interrogate reviewers, arena cross-judge pool" Gemini seat: adversarial review in /interrogate and cross-vendor judge in /arena. Read-only. |
| `poteto-swarm-worker` | Upstream "swarm workers" role: parallel fan-out worker for /swarm and verification spawns in /poteto-mode. |
| `comment-sicko` | Upstream Comment Sicko: comment auditor spawned by /no-comments to flag noisy comments and roundabout code. |
| `poteto-escalation` | OMP first escalation seat under pstack's failure-gated escalation rule: takes over after two failed runs by the step's owning agent and a premise check. Can edit code. |
| `poteto-fable` | Upstream "Fable 5.2 exception" escalation seat: takes over after two failed poteto-escalation runs, or immediately when the user names Fable for the task. Can edit code. |
| `poteto-grill-critic` | OMP drift-critic seat for poteto-grill: checks the finished execution brief against the user's verbatim words for dropped requirements, scope drift, or contradictions. Read-only. |
| `poteto-independent-reviewer` | OMP async independent review seat standing in for Cursor's Bugbot: runs in the background without blocking uncoupled todo steps (anchored to an explicit commit range so parallel work stays clean), pausing only before tightly coupled steps or final merge/PR/handoff. When structured results (correct/incorrect + P0–P3 findings) arrive, confirmed issues spawn a fresh fix delegate. Read-only. |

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
