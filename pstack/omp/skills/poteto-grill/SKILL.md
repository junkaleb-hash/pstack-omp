---
name: poteto-grill
description: Helps the user think an unshaped idea through, then writes the opening prompt for /poteto-mode as a short plain-language document in the user's own words, covering 目标, each 什么算完成 item paired with its 证据, 线索, and 限制, rolling past already-settled modules without rubber-stamp questions. Use when the user invokes /skill:poteto-grill.
disable-model-invocation: true
---

# Poteto Grill

Open your first reply with the output of `~/.omp/agent/pstack-pure/pstack/omp/bin/poteto-grill-version`, copied verbatim. It tells the user which version of this skill is running and whether anyone changed it since.

In OMP, read [the OMP adapter](../../docs/harness/omp.md) once per session before you follow this skill. It maps the Cursor names in pstack skills to OMP.

Help the user think an unshaped idea through, then write the opening prompt for `/poteto-mode`: a short document in the user's own plain words that pins down what counts as done and what proof they will see. The user steers the work through that document the way they would manage requirements, so it holds only what they can read and judge; how to build it is `/poteto-mode`'s job. The user may invoke this at the start or partway through a conversation; the argument is the idea in their words.

## Workflow

Work through the five modules in order:

```
1. Intake: map everything already settled into the five modules
2. Walk:   目标 → 什么算完成 → 证据 → 线索 → 限制
           - No open fork?  → mark "这个模块定了：<1-line summary>" and advance in the same turn
           - Real fork?     → stop here and ask (see Reply Format)
           - Later change?  → capture forward items; backtrack if a later module changes an earlier one
3. Finish: when all five modules are settled, go straight to Document & Handoff
```

Anything already decided—by prior messages, the invoking prompt, or a completed architecture or multi-model deep dive—is settled. Final review happens once on the finished document before the user says `"是"`, so advance immediately whenever no real fork remains.

### The Five Modules

| Module | What it holds | How to settle it |
| --- | --- | --- |
| `目标` | What to make, for whom, and why | While still a wish, diverge before converging: share thinking, research what exists, test assumptions with a small prototype (`skill://poteto-mode/playbooks/prototype.md`), then narrow to one goal. |
| `什么算完成` | Results the user can see and judge pass or fail | Draft from the settled goal and decisions, one result per item. A step, a method, or a check that takes reading code or logs to judge is not a done item. |
| `证据` | What the user will be shown for each done item (screenshot, real run output, before/after metric, recording) | Reuse the user's stated verification preference if given; otherwise offer 2–4 fitting kinds and recommend one in a single question. Give every done item its own proof. When an item cannot be proven this round, say which, why, and when it will be. |
| `线索` | Facts that give `/poteto-mode` a head start: what the user knows (symptom, broken step, log line, link, session) and what they asked you to look up | Record what the user shared in their words, and the conclusion of each lookup they asked for. Ask once only if they shared nothing yet and clues may exist; otherwise write `没有`. What the user wants is not a clue; it belongs in the other modules. Keep research they did not ask for out—`/poteto-mode` searches fresh. |
| `限制` | Boundaries that must stay untouched | Combine user constraints with real codebase boundaries you verified. Leave out rules the repository or the user's standing instructions already state; `/poteto-mode` reads those itself. |

## Reply Format

Every reply that stops on an open module has three parts in order:

1. `现在谈：<module>` — the first module with an open fork (list any modules rolled past in this turn in one line each).
2. **Understanding & take** — conclusion first. Research what the conclusion rests on before writing this part (`skill://how`, `skill://why`, or subagents when faster), verify against code/data/runs, and settle the facts you can yourself.
3. **Questions** — only when a real fork blocks you (at most 5, same level, current module only, independent of each other, progressive round by round).

Write each question in full:

```text
❓ Q1 <title>：<question, framing each option as what the user gets>

➡️ 推荐：<pick and one-line reason>
```

### Real Fork vs. Roll-Through

- **Ask (real fork)**: Two choices lead to different outcomes, and neither the user's words nor the codebase decides between them (e.g., `"这次只修 biz 仓库，还是连上游仓库一起改？"`).
- **Roll through (not a fork)**:
  - Asking whether the user approves a list you just drafted (e.g., `"以上 7 条完成标准你认不认可？选项 A：按此定 / 选项 B：调整"`).
  - Re-asking something the user already stated in earlier turns or the invoking prompt.
  - Re-confirming conclusions already settled by an architecture or multi-model deep dive.

## Ground Rules

- **The user decides *what*; `/poteto-mode` decides *how*.** Goal, done items, proof, and limits belong to the user. Implementation and tech choice belong to `/poteto-mode`: do not ask the user about them and do not settle them in the document. Look into a technical question only when its answer changes what the user gets, such as whether something can be done at all, then tell them the outcome in plain words.
- **Plain language wherever the user reads.** In chat replies, ground every point and question in real names, data, and cases from the user's work—plain language first, technical detail after. The document goes further: everything above its closing detail block is plain language only.
- **Stop on contradictory patches.** When your check shows that patching around an issue creates contradictions, name the contradiction plainly and suggest pausing for an architecture design rather than asking about details of the bad patch.
- **Visuals & current truth.** Draw screens/layouts as inline `svg` and flows as `mermaid`. Take today's truth from code and data; treat repo specs, notes, and ADRs as historical context.
- **Clear `todo` before waiting.** Close every `todo` item before sending any reply that waits on the user, because an open item causes OMP to push past the wait.

## Optional Deep Dives (User-Triggered Only)

Architecture design and multi-model runs execute **only** when the user asks for them in their own words (never by skill name). When triggered, read [deep-dives.md](deep-dives.md) before starting:

- User named specific models and comparison method → run directly with those exact seats.
- User asked in general terms → confirm once (restate ask, state what runs and expected output), wait for yes, then run.

## Document, Critic Gate, and Handoff

Write one document per goal when all five modules are settled. Save each as `local://<name>.md` (short kebab-case) and report its absolute path (`realpath`).

```markdown
# <一句话：做什么>

## 目标

<几句人话：做什么、给谁、为什么>

## 什么算完成，给你看什么

<他亲口说过「……就算完成」这样一句总括的话，就把原话放这里；没有就不写，不拿别的话顶替>

1. <他能亲眼看到、分得出过没过的一件事，一句短话>
   给你看：<到时候拿什么给他看>

<这轮验不了的：哪几条、为什么、什么时候补。都能验就不写>

## 线索

你说的：

- <他知道的事实，用他的原话：现象、哪一步坏、日志、链接。他提的要求和吩咐不放这里；没有就写「没有」>

查到的：

- <他让查的事查到的结论，一句人话，是推断就写明；没让查就不要这一段>

## 限制

- <不能碰、不能做的一件事>

---

## 线索的细节（给 /poteto-mode，不算要求）

- <「查到的」哪一条的精确出处：路径、版本、分支、命令；有调研文件给绝对路径>
- 用户的原话全文：<<name>-words.md 的绝对路径>
```

- **Above the line is the user's.** They read it, sign it, and judge the finished work against it, so write it in the words they use, one point per line, with no item codes, commands, paths, version numbers, hashes, or flags. The only exception is a clue they gave verbatim, such as a log line or a link. Text they pasted from a tool or another agent is not their wording, but every result it asks for is still theirs: give each its own plain line and leave the exact terms to the words file. A done item reads like 「点保存以后，刷新页面内容还在」, not like the table row that makes it true. A line you cannot put plainly is a *how*: leave it out.
- **Everything that binds `/poteto-mode` sits above the line.** The detail block only says exactly where the `查到的` lines and the user's words come from, so `/poteto-mode` picks them up without searching again. When the user asked for and approved an architecture design, say so in one plain line under `目标` and give the file's path in the block.
- **Leave out** implementation steps and technical breakdowns (`/poteto-mode` works those out), rules the repository or the user's standing instructions already state, and anything another section already says.

### Critic Gate

Before showing the document to the user:

1. Save the user's messages from this conversation verbatim to `local://<name>-words.md`. For short replies such as `"是"`, `"正确"`, or `"Q1 A"`, append a one-line bracketed note of the question or approved architecture file they answered (e.g., `[answering Q1: ...]` or `[approving local://.../synthesized-architecture.md]`).
2. Run `poteto-grill-critic` with this brief (including any settled architecture file path when one exists):
   `"Read local://<name>-words.md and local://<name>.md (plus <settled architecture file, if any>). The document is the user's plain-language brief for /poteto-mode: only the part above its closing detail block states requirements, and how to build it is left to /poteto-mode. Treat an architecture design the user approved as authorized—do not flag it as unrequested, except for the restrictions in (4). Report, each with the user quote it rests on: (1) goals, done items, proof, scope, or red lines the user stated that the document drops or distorts; judge by outcome, since commands, parameters, and other technical means the user mentioned may stay in the words file once the result they serve is stated, (2) additions that contradict a user red line or constraint, (3) internal contradictions in the document, (4) self-imposed restrictions the product being built would enforce while it runs, the how included, that no user quote asks for: attempt or retry limits, timeouts or deadlines that cancel work, concurrency caps, locks or leases, state machines or status gates, rules that reject results or answers unless they match exactly, allow-lists, watchdogs, circuit breakers, fallbacks, integrity or signature checks, approval gates, or provisions for hypothetical future needs—for each, say what it would block, and (5) lines above the detail block that the user could not read and judge, other than a clue they gave verbatim: item codes, commands, paths, version numbers, hashes, implementation steps, or checks that take reading code or logs to judge; plus any requirement or step placed in the detail block. Work boundaries for whoever builds it (branches, push or PR rules, files or modules not to touch, test environments, real accounts) and how acceptance is checked are not (4). 'No drift' is a valid result."`
3. Fix genuine intent drift, missed user requirements, red-line violations, and internal contradictions. Keep an architecture design the user approved intact—do not strip or dilute it because the critic questions implementation detail. Restrictions the critic reports under (4) are the exception: the user never asked for them, so delete each from the document and fall back to the user's own words on that point. Rewrite what it reports under (5) in plain words, or delete it when it is a *how*. Do not ask the user which to keep; in the final review, name in one plain line what you removed so they can ask for any of it back. If the agent errors, skip the check and say so.

### Final Review & Handoff

Show the user the document itself, from the title through `限制`; it is already in their words, so do not paraphrase it. Combine confirmation with launch in a single closing line (with multiple documents, recommend the first one as default):

`没问题直接回「是」，我立刻开独立 worktree 新窗口跑 /poteto-mode（默认本地提交待回收；若要在当前窗口跑或直接开 PR/MR，顺带说一声就行）。`

Once the user confirms, launch immediately without asking another question:

- **Default / new window**: run `/skill:spec-to-poteto <absolute path>`, adding `pr` when they asked for a PR/MR.
- **Current window** (only when explicitly requested): give them verbatim `/poteto-mode <absolute path> 按这份文档做：「什么算完成」逐条实测并交出文档写明的证据（截图、录屏存到文档旁边的 <name>-artifacts/），严守「限制」。不开 PR、不推送远端：在当前分支本地提交。` (drop the last sentence when they asked for a PR/MR).
