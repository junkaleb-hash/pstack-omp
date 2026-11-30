<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pstack/omp/assets/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="pstack/omp/assets/hero-light.svg">
  <img alt="pstack for OMP — Lauren Tan's pstack engineering workflow natively on oh-my-pi" src="pstack/omp/assets/hero-light.svg" width="100%">
</picture>

<br>

**English** · [日本語](README.ja.md) · [中文](README.zh-CN.md)

[![OMP 19.2.1+](https://img.shields.io/badge/OMP-19.2.1%2B-18181B?style=flat-square&labelColor=27272A)](https://github.com/can1357/oh-my-pi)
[![Upstream pstack](https://img.shields.io/badge/upstream-cursor%2Fplugins-B45309?style=flat-square&labelColor=27272A)](https://github.com/cursor/plugins/tree/main/pstack)
[![Upstream Edits](https://img.shields.io/badge/upstream_edits-0_bytes-059669?style=flat-square&labelColor=27272A)](pstack/LICENSE)
[![License: MIT](https://img.shields.io/badge/license-MIT-9E2A42?style=flat-square&labelColor=27272A)](LICENSE)

[Install](#install) · [How It Works](#how-it-works) · [Commands](#quick-usage) · [Skills & Agents Handbook](harness/pstack-omp/README.md)

</div>

---

Run Lauren Tan's [**pstack**](https://github.com/cursor/plugins/tree/main/pstack) natively on [**oh-my-pi**](https://github.com/can1357/oh-my-pi) (OMP).

This standalone repository mirrors only the upstream `pstack` files from `cursor/plugins` byte-for-byte—with zero unrelated plugins—alongside the OMP adapter layer and prebuilt `harness/pstack-omp/` runtime tree. Upstream changes are continuously synced, adapted, and verified against a real OMP process before being published to `main`, so every pstack playbook, principle, and skill works out of the box.

> [!TIP]
> **Why run pstack on OMP?** **Model freedom.** Cursor's catalog no longer supplies the latest GPT-6 and Codex models (older GPT-5.6 remains only on a temporary extension, billed at API rates outside included pools and without ChatGPT subscription auth). On OMP, you can freely mix Claude, GPT-6 / Codex, Gemini, DeepSeek, and any subscription or API you already own—assigning every pstack role the exact model that fits it best.

## Numbers from Daily Use

Running as my daily production environment since October 2026:

| `/poteto-mode` Sessions | Role Subagent Runs | Upstream Syncs | Local Commits *(55d before → after)* |
| :---: | :---: | :---: | :---: |
| **296** | **6,478** | **19 synced · 0 broken** | **5,796 → 7,015** *(merges 249 → 1,080)* |

## Install

Requirements: **OMP 19.2.1+**, **Bun**, and **git**. *(macOS launchd is only needed for maintainer auto-sync; Tern is only needed if you use `spec-to-poteto`.)*

| Setup | What You Get | Extra Dependencies |
| :--- | :--- | :--- |
| **Option A · Pure pstack** | 100% upstream pstack adapted to OMP, zero personal extras | None |
| **Option B · Full setup** | Pure pstack + `poteto-grill` + `spec-to-poteto` + optional [`jev-omp`](https://github.com/junkaleb-hash/jev-omp) | Tern *(for `spec-to-poteto`)* |

### Option A: Pure pstack on OMP

1. **Clone the repository:**

   ```sh
   git clone https://github.com/junkaleb-hash/pstack-omp.git
   ```

2. **Mount the generated runtime tree in `~/.omp/agent/config.yml`** *(hiding my two personal skills is optional; both are manual-only and never auto-trigger)*:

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

3. **Bind your role models:** Restart OMP and run `/skill:setup-pstack`. It reads your available models via `omp models` and walks you through binding all 18 pstack role agents *(or configure them anytime in `/agents`)*.

4. **Verify everything loads and responds:**

   ```sh
   pstack/omp/bin/pstack-check load
   ```

5. **Stay up to date:** Run `git pull` inside `pstack-omp` anytime to pull verified upstream pstack and OMP adapter updates together.

### Option B: Full Setup (with My Daily Extras)

Follow Option A without `ignoredSkills` to unlock three extras built around real-world pstack friction points:

1. **`poteto-grill` — nail down the spec before burning a long run**<br>
   pstack's playbooks go deep and run long. Starting from a vague idea invites hallucinations and wasted turns—especially for non-engineers or half-formed ideas. `/skill:poteto-grill <idea>` interviews your idea and aligns it with Lauren's workflow before `/poteto-mode` starts, while a fixed read-only critic (`poteto-grill-critic`) checks the brief against your verbatim words before handoff.

2. **`spec-to-poteto` — auto worktree, watchdog, and verification; merge and cleanup wait for you (remote-bot friendly)**<br>
   Hands a confirmed brief to an isolated git worktree and Tern tab running `/poteto-mode`, attaches a zero-token background watchdog, and wakes your main pane when the run finishes or asks a question. On a finished run the main pane verifies and reports; it merges, closes the tab, and removes the worktree only after you say `回收` or `可以合并`. Fully CLI-driven, so external bots can also trigger and monitor runs remotely.

3. **`jev-omp` — companion OMP plugin for automatic model routing and quota balance**<br>
   A separate, standalone OMP plugin ([**junkaleb-hash/jev-omp**](https://github.com/junkaleb-hash/jev-omp)) that works with any OMP agent. On every subagent spawn, TypeSafe's Jev classifier reads the task brief, routes it to the right model pool (frontend, backend, vision, lightweight text, etc.), and balances burn rate across subscriptions.
   - **Production numbers:** Across its first 2 days (**149** routed spawns), it spread work across **11 models from 3 providers** with **0** classifier errors, **918 ms** median latency, and **~$0.00008** per spawn (~$0.012 total).

## How It Works

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pstack/omp/assets/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="pstack/omp/assets/architecture-light.svg">
  <img alt="pstack-omp architecture: cursor/plugins upstream mirrored byte-for-byte into OMP adapter and generated runtime tree" src="pstack/omp/assets/architecture-light.svg" width="100%">
</picture>

</div>

Cursor's `Task` tool accepts a model on every call; OMP binds models to agent definitions by default (`task.perCallModel` off). The adapter layer bridges that gap cleanly:

- **One agent per role:** Every row in pstack's model table becomes an OMP agent (`poteto-feature`, `poteto-bug-fix`, `poteto-judgment`, Lauren Tan's failure-gated `poteto-escalation` and `poteto-fable`, arena runners/reviewers, plus `poteto-independent-reviewer` for async non-blocking background review standing in for Cursor's Bugbot) — **21 agents** total including helpers.
- **Adapter file instead of upstream edits:** [`pstack/docs/harness/omp.md`](pstack/docs/harness/omp.md) maps every Cursor tool, field, path, and model slug to OMP. The `poteto-mode` extension injects it automatically into `/poteto-mode`, manually invoked pstack skills, and pstack subagents.
- **Generated runtime tree:** [`bin/generate-omp-tree.mjs`](pstack/omp/bin/generate-omp-tree.mjs) runs upstream's own generator against the OMP adapter to produce `harness/pstack-omp/`. Upstream `tdd` and `teach` become `pstack-tdd` and `pstack-teach` so Matt Pocock's skills keep the bare names.
- **Pause-list safety gate & mode controls:** Inside pstack sessions only, dangerous git/gh commands (force-pushing or deleting `main`/`master`/`trunk`/default branch, `git push --mirror`, `gh repo delete`) pause for confirmation. Ships with a status-bar badge, `Option+Shift+O` (`Alt+Shift+O` on Linux/Windows) toggle, `omp --poteto` startup flag, and follow-up queuing while busy.
- **Verified auto-sync & publish (maintainer optional, macOS):** `pstack/omp/bin/watch-upstream` monitors `cursor/plugins` and spawns an isolated worktree + Tern OMP `poteto-mode` session to adapt, test, and publish via `finalize-pstack-sync` + `publish-standalone` *(lightweight daily `pstack/omp/bin/update-pstack` also included)*. End users only need `git pull`.

## Quick Usage

| Command / Shortcut | Purpose |
| :--- | :--- |
| `/poteto-mode <task>` | Enable `poteto-mode` and start a task (`/poteto-mode off` to disable) |
| `Option+Shift+O` *(Win/Linux: `Alt+Shift+O`)* | Toggle mode without sending a turn (`omp --poteto` enables at startup) |
| `/skill:setup-pstack` | Auto-detect local models and configure all 18 role agents |
| `/skill:poteto-grill <idea>` | Clarify an idea into a crisp execution brief |
| `/skill:spec-to-poteto <brief>` | Run that brief in an isolated git worktree and Tern tab |
| `/skill:<name>` | Invoke any other pstack skill ([full handbook](harness/pstack-omp/README.md)) |

## Thank You

- **[Lauren Tan](https://github.com/poteto)** — Before pstack, I kept writing my own skills, throwing them out a few days later, and starting over. pstack broke that loop for good. Her playbooks and principles already cover what I kept trying to build, and they do it better. Not a single byte of her files is changed here.
- **[Can Bölük](https://github.com/can1357) & Stencil Labs** — OMP is the best agent harness I have ever used, and all of my daily work runs on it. Thanks for the Tern beta invite too. Tern easily has the best design and taste of any terminal I have used, full stop. OMP itself evolved from Mario Zechner's [Pi](https://github.com/badlogic/pi-mono).
- **[Matt Pocock](https://github.com/mattpocock)** — Before pstack, I lived on [Matt's skills](https://github.com/mattpocock/skills) every day and learned a ton from what he shares in public. `poteto-grill` comes straight from his grilling skill, and his other skills still run alongside pstack here.

<details>
<summary><strong>Maintenance &amp; Known Limits</strong></summary>

### Maintain

Edit only `pstack/omp/` and `pstack/docs/harness/omp.md`. `harness/pstack-omp/` is generated output; everything else is upstream.

```sh
bun test pstack/omp                          # unit tests for extensions, watchdog, and sync scripts
node pstack/omp/bin/generate-omp-tree.mjs    # regenerate harness/pstack-omp
pstack/omp/bin/pstack-check load             # boot real OMP across configured profiles
```

When developing in a `cursor/plugins` workbench checkout, `pstack/omp/bin/pstack-check content` additionally checks byte-for-byte upstream parity and `pstack/omp/bin/publish-standalone` packages and pushes this standalone repository.

### Limits

- Maintainer auto-sync scripts target macOS (launchd + system notifications; `watch-upstream` also uses Tern). Regular users updating via `git pull` do not need them.
- `spec-to-poteto` requires Tern; everything else runs without it.
- Skill and agent frontmatter descriptions shown inside OMP's pickers currently use Chinese summaries; the generated handbook in `harness/pstack-omp/` is trilingual (English / Japanese / Chinese) and upstream English skill bodies stay untouched.
- The pause-list gate catches fixed CLI patterns; deploys, data deletion, and external messages still rely on pstack's prompt rules.

</details>

---

**License:** MIT. Upstream `pstack` is copyright Lauren Tan ([`pstack/LICENSE`](pstack/LICENSE)), `deslop` and the upstream generator script are copyright Cursor (`cursor-team-kit/LICENSE`), and the OMP adapter layer (`pstack/omp/` and `pstack/docs/harness/omp.md`) is copyright 2026 Kaleb ([`LICENSE`](LICENSE)). See `THIRD_PARTY_NOTICES.md` for full provenance details.
