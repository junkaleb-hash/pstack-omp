---
name: poteto-grill
description: "扩展附带，不属于原版 pstack。你带着一个还没想清楚的想法来，它像平常聊天一样陪你想，按五个模块（目标、什么算完成、证据、线索、限制）推进：你定做什么、它定怎么做，会话里用你场景的例子说人话；前文已定、架构/多模型已调研出结论或没有真分叉的模块直接跳过，绝不问“上面几条认不认可”这类过场题；发现补丁自相矛盾会直接建议做架构设计。架构设计和多个模型（帮你想或帮你审）由你开口，点名了具体模型就直接跑。全定完后生成给 /poteto-mode 执行的文档，过挑刺席并在最后统一核对一次。"
disable-model-invocation: true
---

# Poteto Grill

In OMP, read [the OMP adapter](../../docs/harness/omp.md) once per session before you follow this skill. It maps the Cursor names in pstack skills to OMP.

Guide the user from an unshaped idea to a five-section execution document that `/poteto-mode` can run directly. The user may invoke this at the start or partway through a conversation; the argument is the idea in their words.

## Workflow

Work through the five modules in order:

```
1. Intake: map everything already settled into the five modules
2. Walk:   目标 → 什么算完成 (D) → 证据 (E) → 线索 → 限制 (C)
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
| `什么算完成` (`D`) | Observable outcomes the user can judge pass/fail | Draft from the settled goal and decisions. |
| `证据` (`E`) | Proof type per `D` (screenshot, real run output, before/after metric, recording) | Reuse the user's stated verification preference if given; otherwise offer 2–4 fitting kinds, recommend one in a single question, then write one `E` per `D` in that kind. |
| `线索` | User-known facts verbatim (symptom, broken step, log line, link, session) | Record what the user already shared verbatim (attach lookup results for items they asked you to check). Ask once only if they shared nothing yet and clues may exist; otherwise write `没有`. Keep your own research out—`/poteto-mode` searches fresh. |
| `限制` (`C`) | Boundaries that must stay untouched | Combine user constraints with real codebase boundaries you verified. |

## Reply Format

Every reply that stops on an open module has three parts in order:

1. `现在谈：<module>` — the first module with an open fork (list any modules rolled past in this turn in one line each).
2. **Understanding & take** — conclusion first. Research before writing this part (`skill://how`, `skill://why`, or subagents when faster), verify against code/data/runs, and settle what you can yourself.
3. **Questions** — only when a real fork blocks you (at most 5, same level, current module only, independent of each other, progressive round by round).

Write each question in full:

```text
❓ Q1 <title>：<question, framing each option as what the user gets>

➡️ 推荐：<pick and one-line reason>
```

### Real Fork vs. Roll-Through

- **Ask (real fork)**: Two choices lead to different outcomes, and neither the user's words nor the codebase decides between them (e.g., `"这次只修 biz 仓库，还是连上游仓库一起改？"`).
- **Roll through (not a fork)**:
  - Asking whether the user approves a list you just drafted (e.g., `"以上 D1~D7 你认不认可？选项 A：按此定 / 选项 B：调整"`).
  - Re-asking something the user already stated in earlier turns or the invoking prompt.
  - Re-confirming conclusions already settled by an architecture or multi-model deep dive.

## Ground Rules

- **User decides *what*; you decide *how*.** Goal, completion criteria, and untouched boundaries belong to the user. Implementation, tech choice, and feasibility belong to you: look it up, decide, state a one-line reason, and let them overrule.
- **Plain language in chat; technical detail in docs.** In chat replies, ground every point and question in real names, data, and cases from the user's work—plain language first, technical detail after. The final document and linked architecture/multi-model files are written for `/poteto-mode` to execute, so keep exact technical detail there.
- **Stop on contradictory patches.** When your check shows that patching around an issue creates contradictions, name the contradiction plainly and suggest pausing for an architecture design rather than asking about details of the bad patch.
- **Visuals & current truth.** Draw screens/layouts as inline `svg` and flows as `mermaid`. Take today's truth from code and data; treat repo specs, notes, and ADRs as historical context.
- **Clear `todo` before waiting.** Close every `todo` item before sending any reply that waits on the user, because an open item causes OMP to push past the wait.

## Optional Deep Dives (User-Triggered Only)

Architecture design and multi-model runs execute **only** when the user asks for them in their own words (never by skill name). When triggered, read [deep-dives.md](deep-dives.md) before starting:

- User named specific models and comparison method → run directly with those exact seats.
- User asked in general terms → confirm once (restate ask, state what runs and expected output), wait for yes, then run.

## Document, Critic Gate, and Handoff

Write one document per goal when all five modules are settled. Save each as `local://<name>.md` (short kebab-case) and report its absolute path (`realpath`). Size it to the goal; keep exact technical detail for settled directions, prototypes, or architecture conclusions (linking sibling architecture/multi-model files in the session directory) and leave unapproved implementation details to `/poteto-mode`.

```markdown
# <一句话：做什么>

## 1. 目标

## 2. 什么算完成

- D1：<他能亲眼看到、分得出过没过的一件事>

## 3. 证据

- E1（对 D1）：<拿什么给他看>

## 4. 线索

- <用户记得的事，用他的原话>（他让查的，附上查到的）

## 5. 限制

- C1：<不能碰、不能做的>
```

### Critic Gate

Before showing the document to the user:

1. Save the user's messages from this conversation verbatim to `local://<name>-words.md`. For short replies such as `"是"`, `"正确"`, or `"Q1 A"`, append a one-line bracketed note of the question or approved architecture file they answered (e.g., `[answering Q1: ...]` or `[approving local://.../synthesized-architecture.md]`).
2. Run `poteto-grill-critic` with this brief (including any settled architecture file path when one exists):
   `"Read local://<name>-words.md and local://<name>.md (plus <settled architecture file, if any>). Treat delegated or user-approved technical/architecture design (the how) as authorized—do not flag it as unrequested, except for the restrictions in (4). Report, each with the user quote it rests on: (1) goals, scope, or red lines the user stated that the document drops or distorts, (2) additions that contradict a user red line or constraint, (3) internal contradictions in the document, and (4) self-imposed restrictions the product being built would enforce while it runs, the how included, that no user quote asks for: attempt or retry limits, timeouts or deadlines that cancel work, concurrency caps, locks or leases, state machines or status gates, rules that reject results or answers unless they match exactly, allow-lists, watchdogs, circuit breakers, fallbacks, integrity or signature checks, approval gates, or provisions for hypothetical future needs—for each, say what it would block. Work boundaries for whoever builds it (branches, push or PR rules, files or modules not to touch, test environments, real accounts) and how acceptance is checked are not (4). 'No drift' is a valid result."`
3. Fix genuine intent drift, missed user requirements, red-line violations, and internal contradictions. Keep settled architecture and multi-model technical design intact—do not strip or dilute it because the critic questions implementation detail. Restrictions the critic reports under (4) are the exception: neither keep them silently nor delete them on your own; list each in a `我额外加的限制` section of the document with what it would block, and ask the user in the handoff which to keep. If the agent errors, skip the check and say so.

### Final Review & Handoff

Walk the user through the document in plain words and combine confirmation with launch in a single closing line (with multiple documents, recommend the first one as default):

`没问题直接回「是」，我立刻开独立 worktree 新窗口跑 /poteto-mode（默认本地提交待回收；若要在当前窗口跑或直接开 PR/MR，顺带说一声就行）。`

Once the user confirms, launch immediately without asking another question:

- **Default / new window**: run `/skill:spec-to-poteto <absolute path>`, adding `pr` when they asked for a PR/MR.
- **Current window** (only when explicitly requested): give them verbatim `/poteto-mode <absolute path> 按这份文档做，逐条实测 D 并给出 E（截图、录屏存到文档旁边的 <name>-artifacts/），严守 C。不开 PR、不推送远端：在当前分支本地提交。` (drop the last sentence when they asked for a PR/MR).
