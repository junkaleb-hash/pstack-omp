<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pstack/omp/assets/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="pstack/omp/assets/hero-light.svg">
  <img alt="pstack for OMP — 把 Lauren Tan 的 pstack 工程工作流原汁原味搬到 oh-my-pi" src="pstack/omp/assets/hero-light.svg" width="100%">
</picture>

<br>

[English](README.md) · [日本語](README.ja.md) · **中文**

[![OMP 19.2.1+](https://img.shields.io/badge/OMP-19.2.1%2B-18181B?style=flat-square&labelColor=27272A)](https://github.com/can1357/oh-my-pi)
[![上游 pstack](https://img.shields.io/badge/%E4%B8%8A%E6%B8%B8-cursor%2Fplugins-B45309?style=flat-square&labelColor=27272A)](https://github.com/cursor/plugins/tree/main/pstack)
[![上游改动](https://img.shields.io/badge/%E4%B8%8A%E6%B8%B8%E6%94%B9%E5%8A%A8-0_%E5%AD%97%E8%8A%82-059669?style=flat-square&labelColor=27272A)](pstack/LICENSE)
[![License: MIT](https://img.shields.io/badge/license-MIT-9E2A42?style=flat-square&labelColor=27272A)](LICENSE)

[安装方式](#安装方式) · [适配原理](#适配原理) · [常用命令](#常用命令) · [完整技能与代理手册](harness/pstack-omp/README.zh-CN.md)

</div>

---

把 Lauren Tan 的 [**pstack**](https://github.com/cursor/plugins/tree/main/pstack) 原汁原味搬到 [**oh-my-pi**](https://github.com/can1357/oh-my-pi)（简称 OMP）上。

本独立仓库从 `cursor/plugins` 只原样同步 `pstack` 用到的上游文件（不带其他无关插件，上游文件一个字节不改），并附上 OMP 适配层与预生成的 `harness/pstack-omp/` 运行目录。上游每次更新都会先在本机拉起真实 OMP 完成适配与验收，全部通过后才推送到 `main`，pstack 全套 playbook、原则和技能开箱即用。

> [!TIP]
> **为什么在 OMP 上跑 pstack 甚至更香？** 核心就一点：**模型更灵活**。Cursor 目录里目前已经拿不到最新的 GPT-6 / Codex 系列（旧版 GPT-5.6 也只是临时延期，且走套餐外按量 API 计费，不能用 ChatGPT 订阅）。而在 OMP 里，Claude、GPT-6 / Codex、Gemini、DeepSeek 以及你手头任何订阅和接口都可以随便混着配，pstack 每个角色都能用上最顺手的模型。

## 日常实测数字

2026 年 10 月起每天当主力环境在跑：

| `/poteto-mode` 主会话 | 角色子代理运行 | 上游同步次数 | 本机总提交 *(切换前后各 55 天)* |
| :---: | :---: | :---: | :---: |
| **296** | **6,478** | **19 次同步 · 0 坏版本** | **5,796 → 7,015** *(合并提交 249 → 1,080)* |

## 安装方式

前置环境：**OMP 19.2.1+**、**Bun**、**git**。*（自动同步脚本仅维护者在 macOS 上用 launchd，`spec-to-poteto` 需要 Tern，其他功能都不依赖这两项。）*

| 方案 | 包含内容 | 额外依赖 |
| :--- | :--- | :--- |
| **方案 A · 纯原版 pstack** | 100% 原版 pstack 的 OMP 适配版，不含个人扩展 | 无 |
| **方案 B · 完整版三件套** | 纯原版 pstack + `poteto-grill` + `spec-to-poteto` + 可选 [`jev-omp`](https://github.com/junkaleb-hash/jev-omp) | Tern *（仅 `spec-to-poteto` 需要）* |

### 方案 A：只要纯原版 pstack（不含我自己的东西）

1. **克隆仓库：**

   ```sh
   git clone https://github.com/junkaleb-hash/pstack-omp.git
   ```

2. **在 `~/.omp/agent/config.yml` 里挂上生成目录** *（想彻底隐藏我自己的两个技能，把它们写进 `ignoredSkills` 就行；两者默认都是手动触发，不叫也不会跑）*：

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

3. **配置角色模型：** 重启 OMP，运行 `/skill:setup-pstack`。它会自动读你本机的 `omp models`，一步步帮你把全部 18 个角色代理配齐 *（也可以随时在 `/agents` 里手动配）*。

4. **跑一遍检查，确认所有技能加载正常、每个角色配的模型都能回话：**

   ```sh
   pstack/omp/bin/pstack-check load
   ```

5. **后续升级：** 在仓库目录里执行 `git pull`，一步同步上游 pstack 更新与 OMP 适配层更新。

### 方案 B：完整版（带上我日常用的三件套）

照方案 A 安装但去掉 `ignoredSkills`，就能用上我针对日常痛点补的三块工具：

1. **`poteto-grill` — 开工前先把需求聊透，防止 AI 幻觉跑偏**<br>
   pstack 的流程又深又长，需求没说清就开工，AI 很容易自己脑补一路跑歪，尤其非专业开发者更容易踩坑。`/skill:poteto-grill <想法>` 先用几轮追问把想法问清楚、对齐到 Lauren 的技能要求，再丢给 `/poteto-mode`；出稿前还会有固定的只读挑刺席（`poteto-grill-critic`）拿你的原话核对有没有漏需求或擅自加戏。

2. **`spec-to-poteto` — 自动开窗、看守、回收，也方便外部 bot 远程控制**<br>
   把确认好的文档丢进独立 git worktree 和 Tern 标签页跑 `/poteto-mode`，后台挂一个零 token 看守脚本，任务跑完或卡在提问时自动叫醒主窗口合并、关标签、删 worktree。整套都是命令行驱动，也很方便接其他外部 bot 来远程遥控干活。

3. **`jev-omp` — 独立 OMP 插件，按任务自动路由模型 + 控成本 + 均摊额度**<br>
   这是一个单独的 OMP 插件（[**junkaleb-hash/jev-omp**](https://github.com/junkaleb-hash/jev-omp)），不绑死 pstack，任何 OMP 代理都能用。每次派子代理前，TypeSafe 的 Jev 分类模型先读任务内容，自动决定扔给前端、后端、看图还是轻量模型池，并按你各家订阅的剩余额度自动均衡消耗。
   - **最直接的数字：** 上线头两天路由 **149** 次派活，自动分流到 **3 家厂商的 11 个模型**，分类器 **0** 报错，额外延迟中位数 **918 ms**，单次分类成本约 **$0.00008**（149 次总共花了一美分出头）。

## 适配原理

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pstack/omp/assets/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="pstack/omp/assets/architecture-light.svg">
  <img alt="pstack-omp 架构：cursor/plugins 上游原样同步 → OMP 适配层 → harness/pstack-omp 运行目录" src="pstack/omp/assets/architecture-light.svg" width="100%">
</picture>

</div>

Cursor 的 `Task` 每次派活可以直接传模型，OMP 默认关闭 `task.perCallModel`，模型绑在代理名上。整个移植围绕这个差异做了几件事：

- **按角色拆代理**：把 pstack 模型表里的每个角色拆成独立 OMP 代理（`poteto-feature`、`poteto-bug-fix`、`poteto-judgment`、Lauren 原版的失败升级席 `poteto-escalation` / `poteto-fable`、arena 选手与评审、顶替 Cursor Bugbot 在后台异步非阻塞审查的 `poteto-independent-reviewer` 等，含辅助代理共 **21 个**）。
- **用适配表代替改源码**：[`pstack/docs/harness/omp.md`](pstack/docs/harness/omp.md) 把所有 Cursor 工具、字段、路径、模型代号映射到 OMP，`poteto-mode` 扩展自动注入系统提示词。
- **脚本生成运行目录**：[`bin/generate-omp-tree.mjs`](pstack/omp/bin/generate-omp-tree.mjs) 直接复用上游生成脚本套用适配表，产出 `harness/pstack-omp/`。上游的 `tdd` 和 `teach` 改名叫 `pstack-tdd`、`pstack-teach`，把原名留给 Matt Pocock 的同名技能。
- **安全护栏与模式控制**：仅在 pstack 会话内拦截对 `main`/`master`/`trunk`/默认分支的强推和删除、`git push --mirror`、`gh repo delete`，确认后才放行；自带状态栏标记、`Option+Shift+O`（Linux/Windows 为 `Alt+Shift+O`）快捷键开关、`omp --poteto` 启动参数以及忙碌时排队。
- **先验再发的自动同步与发布（维护者可选，macOS）**：跟进 `cursor/plugins` 上游时，可用 `pstack/omp/bin/watch-upstream` 监控上游变动并自动在独立 worktree 拉起 Tern + OMP（`poteto-mode`）检查适配、测试并经 `finalize-pstack-sync` + `publish-standalone` 推送；也保留了轻量日更脚本 `pstack/omp/bin/update-pstack`。普通用户直接 `git pull` 即可。

## 常用命令

| 命令 / 快捷键 | 作用 |
| :--- | :--- |
| `/poteto-mode <任务>` | 开启模式并发出任务（`/poteto-mode off` 关闭） |
| `Option+Shift+O` *(Win/Linux：`Alt+Shift+O`)* | 不触发对话直接开关模式（启动即开用 `omp --poteto`） |
| `/skill:setup-pstack` | 自动检测本机可用模型并配置全部 18 个角色 |
| `/skill:poteto-grill <想法>` | 把想法问成清晰的执行文档 |
| `/skill:spec-to-poteto <文档路径>` | 开独立 worktree 和 Tern 标签页跑任务 |
| `/skill:<名字>` | 调用其他任意 pstack 技能（[全部清单](harness/pstack-omp/README.zh-CN.md)） |

## 感谢

- **[Lauren Tan](https://github.com/poteto)** — 用上 pstack 之前，我一直陷在自己写 skill、用两天不满意又推倒重写的死循环里。pstack 彻底让我停手了——她的 playbook 和原则本身就已经很完整，根本没必要自己重复造轮子。这里只做 OMP 适配，她的原文件一个字节都没动。
- **[Can Bölük](https://github.com/can1357) 和 Stencil Labs** — OMP 是我用过最好的 agent harness，现在每天的活全跑在上面。也要谢谢给我 Tern 的内测资格。Tern 的审美是真的绝，我用过的所有终端里它最好看，没有之一。OMP 本身是从 Mario Zechner 的 [Pi](https://github.com/badlogic/pi-mono) 演进来的。
- **[Matt Pocock](https://github.com/mattpocock)** — 用 pstack 之前我一直主力用 [Matt 的 skills](https://github.com/mattpocock/skills)，从他公开分享的东西里学到很多。这里的 `poteto-grill` 就是照着他的 grilling 改的，他的其他技能现在也和 pstack 并行用着。

<details>
<summary><strong>维护说明与已知局限</strong></summary>

### 维护

平时只改 `pstack/omp/` 和 `pstack/docs/harness/omp.md`。`harness/pstack-omp/` 是脚本生成的，其余路径全是上游原文件。

```sh
bun test pstack/omp                          # 跑扩展、看守与同步脚本的单元测试
node pstack/omp/bin/generate-omp-tree.mjs    # 重新生成 harness/pstack-omp
pstack/omp/bin/pstack-check load             # 拉起真实 OMP 校验各配置档
```

在对接 `cursor/plugins` 的本地工作台仓库里，还可以运行 `pstack/omp/bin/pstack-check content` 校验上游零改动，并用 `pstack/omp/bin/publish-standalone` 打包推送本独立公开仓库。

### 局限

- 维护者侧的自动同步脚本按 macOS 编写（launchd + 系统通知，`watch-upstream` 还依赖 Tern）；普通用户通过 `git pull` 更新不受限制。
- `spec-to-poteto` 依赖 Tern，不用 Tern 时其他功能照常工作。
- OMP 选择器里展示的技能与代理 frontmatter 简介目前为中文；`harness/pstack-omp/` 下的技能与代理手册已提供英/日/中三语版本，上游英文技能正文保持原样。
- 暂停清单护栏只拦固定写法的命令行操作；部署上线、删业务数据、对外发消息仍由 pstack 规则约束。

</details>

---

**许可：** MIT。pstack 上游版权归 Lauren Tan（[`pstack/LICENSE`](pstack/LICENSE)），`deslop` 与上游生成脚本版权归 Cursor（`cursor-team-kit/LICENSE`），OMP 适配层 `pstack/omp/` 与 `pstack/docs/harness/omp.md` 版权归 2026 Kaleb（[`LICENSE`](LICENSE)）。完整来源说明见 `THIRD_PARTY_NOTICES.md`。
