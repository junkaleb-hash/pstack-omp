# pstack in OMP

pstack skills use Cursor names. In OMP, read this file once per session, then map each Cursor name in a skill with the tables below. `<pstack>` means the folder that holds `skills/`, `agents/`, and `docs/`. If a Cursor field has no row, drop it and say so. Never pass a field or value the tool schema rejects.

## Tools

| Cursor | OMP |
| --- | --- |
| `Task` | `task`. One call with N `tasks[]` items spawns N subagents in parallel. Set each item's `agent` per Subagent fields and Models. |
| `AskQuestion` | `ask` |
| Open a todolist, or copy steps into the todolist tool | `todo`, with the playbook's steps as the first items. |
| Run another pstack skill (`/name` or "the **name** skill") | `read` `skill://<name>` and follow it. Only the 24 entries under `## Principles` use `skill://principle-<name>` (e.g., `skill://principle-prove-it-works`); standalone skills in `## Non-negotiables` keep bare names (`skill://unslop`, `skill://technical-writing`, `skill://benchmark-checklist`, `skill://show-me-your-work`, `skill://architect`, `skill://swarm`, `skill://arena`, `skill://interrogate`, `skill://no-comments`). When you tell the user to type it, write `/skill:<name>`; `/poteto-mode` is its own command. Two skills are renamed because the user's own skills keep the bare names: **tdd** is `pstack-tdd`, **teach** is `pstack-teach`. |
| `Read`, `Write`, `StrReplace`, `Shell`, `Grep`, `Glob` | `read`, `write`, `edit`, `bash`, `grep`, `glob`. `find` answers behavior questions such as "where is X handled". |
| Web search | `web_search` |
| Wait for a subagent | Results arrive on their own. Call `wait` only when you are blocked with nothing else to do. Never poll. |
| `/loop until X` | `/goal` when `goal.enabled` is on. Otherwise run the autonomous-run playbook by hand. |
| Plan Mode | OMP's plan mode. |

## Subagent fields

| Cursor | OMP |
| --- | --- |
| `subagent_type` | `agent` on the `task` item. Use the role's agent from Models. A spawn with no role uses a plain agent: `poteto-agent` for helpers, as poteto-mode's Subagents section says; `poteto-task` or `poteto-readonly` only where a skill names `generalPurpose`. Never use the host's own `task`, `scout`, or `reviewer` agents for a pstack spawn: they carry OMP's generic prompt instead of the pstack delegate block, so the helper loses this adapter and the poteto-mode path. |
| `subagent_type: generalPurpose` | `agent: "poteto-task"`, or the role's agent. |
| `poteto-agent`, `comment-sicko` | The role's agent (Models) for a playbook delegate whose job falls under a role line, plain `poteto-agent` otherwise. `agent: "comment-sicko"`. |
| `readonly: true` | `agent: "poteto-explorer"` in `how` (manual `/skill:how`, `/skill:pstack-teach`, or `poteto-grill` research; `poteto-mode` and `why` no longer spawn it), `agent: "poteto-readonly"` otherwise, or the role's read-only agent. None of them have `edit` or `write`. |
| `readonly: false` | `poteto-task`, or the role's agent. |
| `environment: "cloud"` | `isolated: true` on the `task` item. The subagent works in its own git worktree, and its branch comes back to you. Name the branch or commit the worker checks out. |
| `environment: "local"` | Omit. |
| `cloud_base_branch: <b>` | Tell the worker to check out `<b>` first. |
| `run_in_background: true` | Omit. Every `task` spawn runs in the background and delivers its result to you. |
| `resume` | `write agent://<id>` while the agent runs. For a finished one, spawn a new agent and put the earlier result (`agent://<id>`) in its brief. |
| `file_attachments` | List the paths in the brief. |
| `model`, a reasoning level, fast or standard speed | Not `task` fields. The agent carries its model (Models), so skip the per-spawn level and speed choice. |
| `tools` on a spawn | A `task` item's `tools` names eval-defined tools only. Do not use it to restrict a subagent. |
| Nesting depth | One layer. The chat that receives `/poteto-mode` owns every spawn, as upstream's `poteto-agent` says, so pstack's delegates have no `spawns` and no `task` tool. A delegate whose brief is too big for one agent says so in its report, and that chat splits the work. The one exception is `poteto-independent-reviewer`, which may start `poteto-readonly` helpers. |

## Models

Skills name Cursor slugs, such as `claude-opus-5-5-xhigh`, `claude-fable-5-2-high`, `gemini-4-neon-xhigh`, `grok-4.7-xhigh-fast`, or a `gpt-*` slug, and pass them as `Task`'s `model`. OMP's `task` takes no model. Each role has its own agent, and the model is that agent's: the one `/agents` sets for it (`task.agentModelOverrides` in `~/.omp/agent/config.yml`), or your model when none is set. A skill's literal default slug does not resolve here. The role's agent is the value.

| Role line | Spawned upstream as | OMP agent |
|---|---|---|
| feature, refactoring | `poteto-agent` | `poteto-feature` |
| bug-fix | `poteto-agent` | `poteto-bug-fix` |
| perf-issue | `poteto-agent` | `poteto-perf-issue` |
| hillclimb | `poteto-agent` | `poteto-hillclimb` |
| judgment and prose | `poteto-agent` | `poteto-judgment` |
| how (`/skill:how` and `/skill:pstack-teach` read-only grounding; `poteto-mode` stopped routing to `how` in 0.15.41, and `why` spawns no subagent) | `generalPurpose`, `readonly: true` | `poteto-explorer` |
| arena runners | `generalPurpose` | `poteto-runner-claude` |
| arena runners | `generalPurpose` | `poteto-runner-gpt` |
| arena runners | `generalPurpose` | `poteto-runner-gemini` |
| interrogate reviewers, arena cross-judge pool | `generalPurpose`, `readonly: true` | `poteto-reviewer-claude` |
| interrogate reviewers, arena cross-judge pool | `generalPurpose`, `readonly: true` | `poteto-reviewer-gpt` |
| interrogate reviewers, arena cross-judge pool | `generalPurpose`, `readonly: true` | `poteto-reviewer-gemini` |
| swarm workers | `generalPurpose` | `poteto-swarm-worker` |
| Comment Sicko (`/no-comments`; upstream leaves the model to the caller) | `comment-sicko` | `comment-sicko` |
| Escalation (OMP's first step of poteto-mode's failure-gated escalation) | `poteto-agent` | `poteto-escalation` |
| Fable 5.2 exception (poteto-mode Subagents; OMP's last escalation step) | `poteto-agent` | `poteto-fable` |
| Drift critic (OMP's `poteto-grill`: one fixed seat checks the document against the user's words) | `generalPurpose`, `readonly: true` | `poteto-grill-critic` |
| Independent review (OMP's async stand-in for Bugbot: an agent that did not write the code reviews a finished diff or branch in the background) | `generalPurpose`, `readonly: true` | `poteto-independent-reviewer` |

- A panel line (arena runners, interrogate reviewers) is a list with one seat per agent in its rows. Spawn every seat. The arena cross-judge is one `poteto-reviewer-*` agent from a vendor other than your session's (`claude-fable-*` and `claude-*` are one vendor).
- Verification has no role line. poteto-mode runs it on the swarm workers model, so a verification spawn is `poteto-swarm-worker`.
- Independent review has no upstream role line. A review of finished code by an agent that did not write it (after a wave of delegates lands, on a finished commit/branch, before a merge or PR) is one `poteto-independent-reviewer` spawn. **Run it non-blocking by default, like Bugbot:** launch it in the background and keep advancing uncoupled `todo` steps while it reviews. Commit the finished unit first (or target an isolated delegate's branch/commit) so its brief pins an explicit commit range (`<base>..<head>`) plus acceptance criteria and constraints before later steps edit the same worktree; if reviewing uncommitted working-tree changes, keep parallel edits in an isolated worktree or wait first so diffs never collide. Call `wait` explicitly before a tightly coupled step, before a final landing gate (merge, PR creation, or reporting done), or once no uncoupled `todo` steps remain—never end your turn, land, or declare done while an in-flight review is unresolved. When its structured result arrives asynchronously (`overall_correctness` `correct`/`incorrect`, `explanation`, `confidence`, and `findings[]` with `title`, `body`, `priority` 0-3, `confidence`, `file_path`, `line_start`, `line_end`), judge each finding on its merits and spawn a fresh fix delegate for every confirmed issue (naming the reviewed `<head>` SHA alongside current `HEAD` when later commits landed in parallel). The seat carries OMP's `reviewer` definition (same tools and review procedure), and its only helper is `poteto-readonly`; `poteto-readonly` is for small read-only chores (a comparison, a checklist audit, a fact lookup), never for this review.
- Escalation is gated by failures, never by how hard work looks. Read poteto-mode's "two Opus 5.5 xhigh runs of the same brief failed its check" as two runs by the agent that owns the step. After those two runs fail the same check, test the premise both fixes share (the **attack-the-premise** principle skill). If the premise holds, give the step to `poteto-escalation`. If two `poteto-escalation` runs fail the same check, give it to `poteto-fable`. When the user names Fable for this task, go straight to `poteto-fable`. Every run is a fresh agent whose brief carries the original brief, every later directive, each earlier run's failing output, and the current diff. Stop at the first pass. A timeout, missing credentials, or an environment that will not start is not a failed check and never escalates. After two failed `poteto-fable` runs, stop and report the evidence to the user. Say which gate opened each escalation.
- `auto` or `inherit-parent`: the role's agents have no model in `/agents`, so they run on your model.
- The `pstack-models.mdc` rule (`/skill:setup-pstack`): OMP stores each role's model in `/agents` (`task.agentModelOverrides` in the active profile's `config.yml`, found via `omp config path`) rather than `~/.cursor/rules/pstack-models.mdc`. When running `setup-pstack` on OMP:
  1. Run `omp models` to detect the user's actual `provider/model` selectors and supported thinking levels. Never write a selector absent from `omp models`. Read existing overrides with `omp config get task.agentModelOverrides --json` and preserve every non-pstack key when writing back.
  2. Map all **18** agents in the Models table above, not only the 9 role lines in upstream Step 5. The 6 OMP-table seats absent from upstream Step 5 are `poteto-explorer`, `comment-sicko`, `poteto-escalation`, `poteto-fable`, `poteto-grill-critic`, and `poteto-independent-reviewer`. Propose defaults from the user's detected `omp models` (for example: fast coding model for `poteto-explorer` and `comment-sicko`, strong cross-vendor reasoning model for `poteto-independent-reviewer` and `poteto-grill-critic`, strongest non-Fable model for `poteto-escalation`, and Claude Fable 5.2 or strongest available model for `poteto-fable`), and confirm all 18 with the user.
  3. For panel roles (`arena runners` -> `poteto-runner-claude`, `poteto-runner-gpt`, `poteto-runner-gemini`; `interrogate reviewers` and `arena cross-judge pool` -> `poteto-reviewer-claude`, `poteto-reviewer-gpt`, `poteto-reviewer-gemini`), match each seat to a detected model from that vendor when available; if the user lacks a vendor in `omp models`, ask which available model to assign (or leave unset).
  4. Map a slug's effort suffix (`-xhigh`, `-high`, `-medium`, `-low`) to `:level` on the selector (`provider/model:xhigh`); omitting `:level` inherits the session's thinking level. `auto` or `inherit-parent` omits that agent from `task.agentModelOverrides` so it inherits the parent session's model (note: `pstack/omp/bin/pstack-check load` expects an explicit model on every Models-table agent).
  5. Write the merged `task.agentModelOverrides` map into `config.yml` (or let the user apply it in `/agents`) and tell the user they can verify every configured model with `pstack/omp/bin/pstack-check load`.

## Paths

| Cursor | OMP |
| --- | --- |
| `.cursor/skills/`, `~/.cursor/skills/` | `.omp/skills/`, `~/.omp/agent/skills/` |
| `~/.cursor/plugins/`, `.cursor-plugin/plugin.json` | `<pstack>`, this plugin. Read its skills through `skill://<name>`. On this machine `~/.cursor/plugins/` holds Cursor's own copy, which may be older, so never read pstack from there. |
| `.cursor/rules/*.mdc`, always-applied rules | `AGENTS.md`: the project's, and `~/.omp/agent/AGENTS.md` for the user. OMP never reads `.mdc` files. |
| Transcripts in `~/.cursor/projects/<slug>/agent-transcripts/` | `~/.omp/agent/sessions/<folder for the working directory>/*.jsonl`. A session's subagent transcripts sit in the folder named like its file. `history://<agent>` reads a live agent's transcript. Read only this workspace's folder. |
| The agent store, "path in the system prompt" | `local://`, your session's store. Your `task` subagents share it, and it comes back when the session resumes. `realpath local://` prints its directory. |
| `https://github.com/cursor/plugins/blob/main/pstack/<path>` | `<pstack>/<path>` when that file exists. The plugin ships the skills, `docs/guide/`, and `README.md`. Read the local copy and never fetch it. Give the user the URL when they need a link. |
| The MCPs in the Cursor environment, its `mcps/` directory | Mounted MCP commands (`mcp__<server>_<tool>`) in your system prompt; run `<command> --help` in `bash` for a tool's schema, and use `mcp://<uri>` (or `list_resources` / `read_resource`) for MCP resources. |
| `.cursor/worktrees/<repo>/<name>` | The worktree an isolated `task` reports. |

## Cursor-only features

Automations, Bugbot, Cursor cloud agents, and Cursor Projects have no OMP equivalent. Say so, skip that step, and continue. A cloud agent that a skill spawns with `environment: "cloud"` runs as an isolated `task` subagent (Subagent fields). Cursor's cloud-agent product itself, with its dashboard, its URLs, and `/in-cloud`, has no OMP equivalent.

| Cursor | OMP |
| --- | --- |
| Bugbot, "agentic security review" comments | Skip the Bugbot triage steps. When a playbook wants an independent review in their place, spawn `poteto-independent-reviewer` asynchronously in the background (non-blocking for uncoupled `todo` steps; triage its findings when delivered and spawn a fresh fix task if needed). |
| Cursor's pull request tool | `gh`, the playbooks' default forge. `pr://<N>` reads a pull request. |
| `cursor-team-kit` `deslop` | `skill://deslop` |
| `cursor-team-kit` `control-ui` | Web UIs: the `browser` eval global (the user's signed-in Chrome through the OMP Browser Relay extension, or `app: "auto"` for a throwaway browser when the user's login is not needed). Electron: `browser` on its debug port (`app: "http://127.0.0.1:<port>"`), or `computer`. Native desktop UIs: the `computer` eval global (AX tree, window screenshots, input to the window). See Browser and desktop control below. |
| `cursor-team-kit` `control-cli` | `bash` with a pty, or a Tern tab the user can watch: `s=$("<pstack>/skills/spec-to-poteto/scripts/tern-open" --name <tab> --cwd <abs dir> [--expect <text>] -- <cmd…>)` (exit 0 means it runs), then `tern capture "$s" --surfaces`, `tern send "$s" text '…'` with `tern send "$s" keys enter`, and `tern close "$s"`. |
| Cursor's built-in `create-skill` | The `create-skill` skill (`skill://create-skill`). |
| Cursor's built-in babysit, `drive` | Not present. Run the playbook's own steps with `gh`. |
| Custom Mode, Option+Enter or Alt+Enter, Use as Mode, the Agents Window | `/poteto-mode`. It stays on for the session until `/poteto-mode off`. |

## Browser and desktop control

In OMP, an agent drives a browser with the `browser` eval global and a desktop with the `computer` eval global. For a step those cannot do, it falls back to Orca's `tab` or `computer` commands and says what OMP lacked.

- When a pstack skill names Playwright or Cypress specs, a browser/CDP recipe, or any other browser or desktop control tool, do that step with `browser` or `computer`.
- A project's existing Playwright tests are reference only: read them for the pages, controls, and assertions they cover, never run them, and drive the page yourself with `browser`. The same goes for Cypress and any other test framework that opens a browser or drives a desktop. Tests that drive neither (unit tests, plain HTTP tests) run as usual. A verify skill that `create-verification-skill` generates says the same in its Drive section.
- Never use Playwright (`playwright-cli`, the Playwright MCP, a Playwright script you write), or AppleScript, `osascript`, or System Events. Running tests is no way around this: never start Playwright tests yourself (`playwright test`, `pnpm exec playwright …`, a project script that calls it) to drive a page. To see what a page does, operate it with `browser`.
- Leave a project's tests and code as they are: do not migrate, delete, or edit its Playwright dependencies, config, or specs. Tests the user runs himself are not affected.
- When `browser` or `computer` cannot do a control step, do it with Orca's `tab` or `computer` commands; if those cannot either, stop that step and report what is missing. Work that does not depend on that step goes on.

## Reply overrides (OMP)

- **Principle citations**: Still read the leaf `SKILL.md` for every principle you apply, but omit any standalone "principles applied" section at the end of your reply. Unless the user asks, fold any principle that materially changed a decision into a brief parenthetical note next to that decision.
