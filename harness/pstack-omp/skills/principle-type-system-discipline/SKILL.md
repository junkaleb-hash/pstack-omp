---
name: principle-type-system-discipline
description: "设计类型、审函数签名，或用任何静态类型语言写代码时适用：让非法状态写不出来，给有业务含义的基本类型加标记，在边界解析外部数据，穷尽所有分支，从权威的 schema 推导类型。"
disable-model-invocation: true
---

# Type System Discipline

In OMP, read [the OMP adapter](../../docs/harness/omp.md) once per session before you follow this skill. It maps the Cursor names in pstack skills to OMP.

Make the compiler reject impossible states, mismatched primitives, and unhandled variants.

- **Brand semantic primitives.** If two arguments share a primitive type but mean different things, give each its own type. Validate once at creation.
- **External data is untyped until parsed.** JSON, RPC payloads, CLI args, config, environment variables, and database rows go through a parse function at the boundary that returns the typed model.
- **Derive types from authoritative schemas.** When a schema file owns a shape, derive the type from it instead of hand-rolling a parallel one.

For TypeScript syntax, see the **typescript-best-practices** skill.
