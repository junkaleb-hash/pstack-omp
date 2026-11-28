---
name: how
description: "解释代码怎么工作：子系统架构、运行流程，以及某样东西该放在哪一层、归哪个包。派一个只读子代理一次摸清代码并写成讲解。poteto-mode 从 0.15.41 起不再自动调用它，现仅手动调用（或由 pstack-teach / poteto-grill 触发）。问“为什么”用 why。"
disable-model-invocation: true
---

# How

In OMP, read [the OMP adapter](../../docs/harness/omp.md) once per session before you follow this skill. It maps the Cursor names in pstack skills to OMP.

Explore the codebase to answer "how does X work?" questions.

If the scope is ambiguous, state your interpretation and explore. The user can redirect.

## 1. Explain

Spawn one Task subagent with `subagent_type: generalPurpose` and `readonly: true` that explores and explains in one pass. Give it the user's question and this brief:

> You are writing an architectural explanation for a senior engineer. Explore the codebase and write an explanation that a senior engineer unfamiliar with this area could read and walk away with a solid mental model. They should understand the architecture well enough to start working in it confidently. You have read-only access to the codebase.

## 2. Present

Present the subagent's output. Light edits for clarity or context from the conversation are fine. Do not substantially rewrite it.
