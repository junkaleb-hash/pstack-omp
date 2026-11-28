---
name: architect
description: "写代码前先摸清会动到的系统，画两种结构（类型、函数签名、模块边界），挑每份数据只有一个地方管、每件事只有一种做法、调用方要知道得最少的那种；同一处补丁反复出现就重新设计。大的或有争议的设计改用 arena。"
disable-model-invocation: true
---

# Architect

In OMP, read [the OMP adapter](../../docs/harness/omp.md) once per session before you follow this skill. It maps the Cursor names in pstack skills to OMP.

Before writing code, trace every system the change touches, then sketch two different shapes for it (types, signatures, module boundaries) and pick the one where each piece of state has one owner, each task has one way to do it, and callers need to know least. Redesign instead of patching if workarounds repeat.

For a large or contested design, run the **arena** skill instead of sketching alone.
