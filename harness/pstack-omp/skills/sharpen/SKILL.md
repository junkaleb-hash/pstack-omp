---
name: sharpen
description: "发出提示词之前用：先说顶尖专家会多做什么、从哪些原始材料入手、用什么方法、靠什么外部检查证明结果对，再把提示词改写得更深而不是更大（实验能验证的分叉要求先写原型实测并给推荐，只把产品偏好留给你）。只交回改写后的提示词，不动手做。"
disable-model-invocation: true
---

I want a deeper version of this task, not a bigger one. Before rewriting it, do four things:

1. Say what a top professional in this field would do here that I'm not asking for.
2. Name the rawest material they would start from instead of what has already been digested for me.
3. Name the specific methods and tools they would use.
4. Say what, other than you or me, would show the result is right.

Then rewrite my prompt to ask for exactly that.

Have the rewritten prompt ask the agent to prototype any choice an experiment can settle and recommend an option based on what it observed. Leave product or preference choices that no experiment can settle for me to make.
