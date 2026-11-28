# pstack for OMP

English | [日本語](README.ja.md) | [中文](README.zh-CN.md)

Run Lauren Tan's [pstack](https://github.com/cursor/plugins/tree/main/pstack) natively on [oh-my-pi](https://github.com/can1357/oh-my-pi) (OMP).

This standalone repository mirrors only the upstream `pstack` files from `cursor/plugins` byte-for-byte—with zero unrelated plugins—alongside the OMP adapter layer and prebuilt `harness/pstack-omp/` runtime tree. Upstream changes are continuously synced, adapted, and verified against a real OMP process before being published to `main`, so every pstack playbook, principle, and skill works out of the box.

## Thank you

**[Lauren Tan](https://github.com/poteto).** Before pstack, I kept writing my own skills, throwing them out a few days later, and starting over. pstack broke that loop for good. Her playbooks and principles already cover what I kept trying to build, and they do it better. Not a single byte of her files is changed here.

**[Can Bölük](https://github.com/can1357) and Stencil Labs.** OMP is the best agent harness I have ever used, and all of my daily work runs on it. Thanks for the Tern beta invite too. Tern easily has the best design and taste of any terminal I have used, full stop. OMP itself evolved from Mario Zechner's [Pi](https://github.com/badlogic/pi-mono).

**[Matt Pocock](https://github.com/mattpocock).** Before pstack, I lived on [Matt's skills](https://github.com/mattpocock/skills) every day and learned a ton from what he shares in public. `poteto-grill` comes straight from his grilling skill, and his other skills still run alongside pstack here.

## Why pstack can shine even more on OMP

The biggest practical win is **model freedom**.

Cursor's catalog no longer supplies the latest GPT-6 and Codex models (older GPT-5.6 remains only on a temporary extension, billed at API rates outside included pools and without ChatGPT subscription auth). On OMP, you can mix whatever providers and subscriptions you already have—Claude, GPT-6 / Codex, Gemini, DeepSeek, and more—and assign each pstack role the model that fits it best.

## Numbers from daily use

I have lived in this setup every day since October 2026:

- **296** `/poteto-mode` sessions and **6,478** role-subagent runs.
- **19** upstream merges synced, **0** broken updates reaching the active checkout.
- Comparing the 55 days before and after switching: local commits **5,796 → 7,015**, merge commits **249 → 1,080**.

## Install

Requirements: OMP 19.2.1+, Bun, and git. (macOS launchd is only needed for the optional daily updater; Tern is only needed if you use `spec-to-poteto`.)

Choose how you want to run it:

### Option A: Pure pstack on OMP (none of my extras)

You get 100% upstream pstack adapted to OMP. No Tern, no Jev, no extra workflow tools.

1. Clone the repository:

   ```sh
   git clone https://github.com/junkaleb-hash/pstack-omp.git
   ```

2. Mount the generated tree in `~/.omp/agent/config.yml` (optionally hide my two personal skills; both are manual-only so they never auto-trigger either way):

   ```yaml
   extensions:
     - /path/to/pstack-omp/harness/pstack-omp
   skills:
     customDirectories:
       - /path/to/pstack-omp/harness/pstack-omp/skills
       - /path/to/pstack-omp/cursor-team-kit/skills
     ignoredSkills:
       - poteto-grill
       - spec-to-poteto
   ```

3. Restart OMP and run `/skill:setup-pstack`. It reads your available models via `omp models` and walks you through binding all 18 pstack role agents (or configure them by hand in `/agents`).
4. Verify everything loads and every configured model responds:

   ```sh
   pstack/omp/bin/pstack-check load
   ```
5. To update later (both upstream pstack changes and OMP adapter updates), run `git pull` inside `pstack-omp`.

### Option B: Full setup (with my daily extras)

Keep everything from Option A without `ignoredSkills`, and you unlock three extras I built around pstack's real-world friction points:

1. **`poteto-grill` — nail down the spec before burning a long run**
   pstack's playbooks go deep and run long. If you start with a vague idea, AI fills in the gaps with hallucinations and charges off in the wrong direction. `/skill:poteto-grill <idea>` interviews your idea first and aligns it with Lauren's workflow requirements before `/poteto-mode` starts—especially useful for non-engineers or half-formed ideas. A fixed read-only critic (`poteto-grill-critic`) checks the brief against your exact words before handing it over.

2. **`spec-to-poteto` — auto worktree, watchdog, cleanup, and remote-bot friendly**
   Hands a confirmed brief to a fresh git worktree and Tern tab running `/poteto-mode`, attaches a zero-token background watchdog, and wakes your main pane when the worker finishes or asks a question so you can merge, close the tab, and clean up. Because the whole lifecycle is CLI-driven, it is also easy to trigger and monitor remotely from external bots.

3. **`jev-omp` — companion OMP plugin for automatic model routing and quota balance**
   A separate, standalone OMP plugin ([junkaleb-hash/jev-omp](https://github.com/junkaleb-hash/jev-omp)) that works with any OMP agent, not just pstack. When a subagent spawns, TypeSafe's Jev classifier reads the task brief and picks a model from your configured pool (for example, frontend vs. backend vs. vision vs. lightweight text tasks) while balancing burn rate across your subscriptions.
   - **Real numbers:** Across its first 2 days in production (**149** routed spawns), it spread work across **11 models from 3 providers** with **0** classifier errors, **918 ms** median latency, and **~$0.00008** per spawn (~$0.012 total).

## How the OMP port works

Cursor's `Task` tool accepts a model on every call; OMP binds models to agent definitions by default (`task.perCallModel` off). Everything in this adapter layer bridges that gap cleanly:

- **One agent per role:** Every row in pstack's model table becomes an OMP agent (`poteto-feature`, `poteto-bug-fix`, `poteto-judgment`, Lauren Tan's failure-gated `poteto-escalation` and `poteto-fable`, arena runners/reviewers, plus `poteto-independent-reviewer` for async non-blocking background review standing in for Cursor's Bugbot). 21 agents total including helpers.
- **Adapter file instead of upstream edits:** [`pstack/docs/harness/omp.md`](pstack/docs/harness/omp.md) maps every Cursor tool, field, path, and model slug to OMP. The `poteto-mode` extension injects it automatically into `/poteto-mode`, manually invoked pstack skills, and pstack subagents.
- **Generated runtime tree:** [`bin/generate-omp-tree.mjs`](pstack/omp/bin/generate-omp-tree.mjs) runs upstream's own generator against the OMP adapter to produce `harness/pstack-omp/`. Upstream `tdd` and `teach` become `pstack-tdd` and `pstack-teach` so Matt Pocock's skills keep the bare names.
- **Pause-list gate and mode controls:** Inside pstack sessions only, dangerous git/gh commands (force-pushing or deleting `main`/`master`/`trunk`/default branch, `git push --mirror`, `gh repo delete`) pause for confirmation. Includes a status-bar badge, `Option+Shift+O` (`Alt+Shift+O` on Linux/Windows) toggle, `omp --poteto` startup flag, and follow-up queuing while busy.
- **Verified auto-sync & publish (optional, macOS):** Maintainers tracking `cursor/plugins` can run `pstack/omp/bin/watch-upstream` (spawns an isolated worktree + Tern OMP `poteto-mode` session to adapt, test, and publish via `finalize-pstack-sync` + `publish-standalone`) or the lightweight daily `pstack/omp/bin/update-pstack`. End users only need `git pull`.

## Quick usage

- `/poteto-mode <task>` — enable mode and start a task (`/poteto-mode off` to turn off).
- `Option+Shift+O` (`Alt+Shift+O` on Linux/Windows) — toggle mode without sending a turn (`omp --poteto` enables at startup).
- `/skill:setup-pstack` — detect available models and configure all 18 role agents.
- `/skill:poteto-grill <idea>` — clarify an idea into an execution brief.
- `/skill:spec-to-poteto <brief>` — run that brief in an isolated worktree and Tern tab.
- `/skill:<name>` — run any other pstack skill (full list in [harness/pstack-omp/README.md](harness/pstack-omp/README.md)).

## Maintain

Edit only `pstack/omp/` and `pstack/docs/harness/omp.md`. `harness/pstack-omp/` is generated output; everything else is upstream.

```sh
bun test pstack/omp                          # unit tests for extensions, watchdog, and sync scripts
node pstack/omp/bin/generate-omp-tree.mjs    # regenerate harness/pstack-omp
pstack/omp/bin/pstack-check load             # boot real OMP across configured profiles
```

When developing in a `cursor/plugins` workbench checkout, `pstack/omp/bin/pstack-check content` additionally checks byte-for-byte upstream parity and `pstack/omp/bin/publish-standalone` packages and pushes this standalone repository.

## Limits

- The maintainer auto-sync scripts target macOS (launchd + system notifications; `watch-upstream` also uses Tern). Regular users updating via `git pull` do not need them.
- `spec-to-poteto` requires Tern; everything else runs without it.
- Skill and agent frontmatter descriptions shown inside OMP's pickers currently use Chinese summaries; the generated handbook in `harness/pstack-omp/` is trilingual (English / Japanese / Chinese) and upstream English skill bodies stay untouched.
- The pause-list gate catches fixed CLI patterns; deploys, data deletion, and external messages still rely on pstack's prompt rules.

## License

MIT. Upstream pstack is copyright Lauren Tan ([`pstack/LICENSE`](pstack/LICENSE)), `deslop` and the upstream generator script are copyright Cursor (`cursor-team-kit/LICENSE`), and the OMP adapter layer (`pstack/omp/` and `pstack/docs/harness/omp.md`) is copyright 2026 Kaleb ([`LICENSE`](LICENSE)). See `THIRD_PARTY_NOTICES.md` for full provenance details.
