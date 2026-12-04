# pstack for OMP

[pstack](https://github.com/cursor/plugins/tree/main/pstack) 是 Lauren Tan 为 Cursor 写的一套工程工作流：`/poteto-mode`、它的 playbook、原则，以及围绕它们的一组技能。这个仓库让它跑在 [oh-my-pi（OMP）](https://github.com/can1357/oh-my-pi) 上，也是我自己每天在用的那一份。

它放在 `cursor/plugins` 一个 fork 的 `omp` 分支上。上游文件逐字节不动，OMP 需要的东西全在一层适配里，每天有个任务把这层适配重新套到上游的最新版本上。

English: [README.md](README.md)

## 感谢

**Lauren Tan（[@poteto](https://github.com/poteto)）。** 遇到 pstack 之前，我一直在自己造技能：写一套，用一阵，推翻，再写一套。pstack 让我从这个循环里出来了。我想写的东西，她的 playbook 和原则里都已经写好了，而且写得比我好。这里所有的技能都是她的，这个仓库只做适配，她的文件一个字节都没动。

**Can Bölük 和 Stencil Labs。** OMP 是我用过最好的 agent harness，这里的一切每天都跑在它上面。也谢谢 Tern 给我内测资格。论审美，我用过的终端里没有一个比得上 Tern。

**Matt Pocock。** 用 pstack 之前，我一直用的是 [Matt 的技能](https://github.com/mattpocock/skills)，也从他公开分享的东西里学到了很多。现在他的技能仍然和 pstack 并用。`poteto-grill` 就是他的 grilling 技能，改成了最后产出一份 `/poteto-mode` 能直接执行的文档。pstack 的 `tdd` 和 `teach` 在这里改名为 `pstack-tdd` 和 `pstack-teach`，因为原名留给了他的同名技能。

**TypeSafe。** 配套项目 [jev](https://github.com/Kaleb-Swagjun/jev-omp) 用他们的 Jev 分类模型给每个子代理选模型。

## 搬到 OMP 上变了什么

Cursor 的 `Task` 每次派子代理都能指定模型，pstack 正依赖这一点：playbook 给每类活点名一个前沿模型（Claude Opus、Gemini、GPT、Grok）。OMP 的 `task` 默认不收模型（`task.perCallModel` 设置默认关闭），模型跟着代理走。移植的其余部分都从这个差别来。

1. **一个角色一个代理。** pstack 模型表里的每一行角色，在 OMP 里各成一个代理（`poteto-feature`、`poteto-bug-fix`、`poteto-judgment`、arena 的选手和评审等），每个代理的模型在 `/agents` 里设。整棵树共 21 个代理：上游的 `poteto-agent` 和 `comment-sicko`、各角色代理，以及下文列出的几个辅助代理。
2. **每次派活重新选模型。** 装上 jev 后，Jev 读每次派活的任务内容，从该角色的模型池里挑一个，比如界面活给前端强的模型，服务端活给后端强的模型。Jev 把握不足时，走模型池的兜底选项。
3. **用适配说明代替改动。** [`pstack/docs/harness/omp.md`](pstack/docs/harness/omp.md) 把 pstack 里出现的每个 Cursor 工具、子代理字段、路径和模型名对应到 OMP。`poteto-mode` 扩展把它放进总控会话、你单独跑的任一 pstack 技能和每个 pstack 子代理的系统提示词里，并从这些提示词里去掉 OMP 自带的委派章节，避免两套规则叠在一起。
4. **生成出来的目录。** [`bin/generate-omp-tree.mjs`](pstack/omp/bin/generate-omp-tree.mjs) 先用上游自己的生成脚本对着适配说明跑一遍，再补上 OMP 需要的部分：改名的技能、角色代理、扩展，以及每个技能和代理的中文简介。OMP 加载的是生成结果 `harness/pstack-omp/`。
5. **先验证再发布的每日更新。** [`bin/update-pstack`](pstack/omp/bin/update-pstack) 在临时 worktree 里合并上游、重新生成，再用真实的 OMP 进程加载一遍，有扩展加载出错也算失败；全部通过才快进到日常使用的那一份。在这之前任何一步失败，日常那一份都不动，并弹出通知。发布之后它只做两件事：把新技能补进 `skills.includeSkills`，报告没设模型的角色代理；如果补白名单失败，已发布的版本保留，通知里会写明。[`bin/adopt-local-edits`](pstack/omp/bin/adopt-local-edits) 会先把在原地做的改动提交下来，免得丢失。

### 我自己加的部分

这些可以不用，也可以删掉，不影响 pstack 本身。

| 内容 | 作用 |
|---|---|
| `poteto-grill` | 把一个还没成形的想法，问成一份全是人话的执行文档（目标、什么算完成和给你看的证据、线索、限制）。源自 Matt Pocock 的 grilling 技能。 |
| `poteto-grill-critic` | `poteto-grill` 里固定的一个挑刺席：对照你的原话，查文档有没有漏掉、改掉或多加的内容。 |
| `spec-to-poteto` | 把确认好的文档放进独立的 git worktree 和 Tern 标签页，用 `/poteto-mode` 执行。一个不耗 token 的看守进程在任务完成或提问时唤醒你的主窗口；任务完成时主窗口只核验并汇报，等你说「回收」或「可以合并」后才合并、关标签、清理 worktree。 |
| `poteto-independent-reviewer` | 代替 Cursor 的 Bugbot，OMP 上没有 Bugbot。由一个没写这段代码的代理只读审已经做完的 diff 或分支，交回结构化结论和问题清单，每条带 P0–P3 优先级、把握程度、文件和行号。 |
| `poteto-readonly`、`poteto-task` | 没有 pstack 角色的派活用的只读和通用帮手。 |
| 暂停清单护栏 | 只在 pstack 会话里生效：强制推送到 `main`、`master`、`trunk` 或远程默认分支，删除这类分支，`git push --mirror`，`gh repo delete`，都要你确认后才执行。没写分支名的推送按 git 实际会推到哪里判断；目标核实不了的强推或删除，也会问你。 |
| 模式控制 | `/poteto-mode` 开着时状态栏有标记；有切换快捷键；`omp --poteto` 启动即开启；代理忙时发的任务排到当前一轮之后。 |
| 多配置档检查 | `pstack-check load` 和每日更新会检查每个 OMP 配置档（`~/.omp/profiles/*`），不只默认那个。 |

## 用了两个月

从 2026-10-05 起我每天都在用。按我本机所有仓库算，之前 55 天提交 5,796 个，之后 55 天 7,015 个；合并提交从 249 个变成 1,080 个。代理用的是我的 git 身份，它们的提交也算在里面。

这两个月里，我在 296 个会话里开过 `/poteto-mode`，6,478 个子代理以 pstack 角色代理的身份跑过。每日更新自己合并了 10 次上游，没有一次把没通过检查的版本发布出去。Jev 上线头两天，给 149 次派活选了模型，分类器没出过错。

## 安装

需要 OMP（在 19.2.1 上测过）、Bun 和 git。每日更新用的是 macOS 的 launchd，`spec-to-poteto` 需要 Tern；没有它们，其余部分照常可用。

1. 克隆 `omp` 分支。这个 fork 带着 Cursor 的所有插件，所以只检出 pstack 用到的部分：

   ```sh
   git clone --filter=blob:none --sparse --branch omp https://github.com/Kaleb-Swagjun/pstack-omp.git pstack-omp
   cd pstack-omp
   git sparse-checkout set pstack cursor-team-kit/skills/deslop harness/pstack-omp scripts
   ```

2. 在 `~/.omp/agent/config.yml` 里指向生成的目录：

   ```yaml
   extensions:
     - /path/to/pstack-omp/harness/pstack-omp
   skills:
     customDirectories:
       - /path/to/pstack-omp/harness/pstack-omp/skills
       - /path/to/pstack-omp/cursor-team-kit/skills
   ```

3. 重启 OMP，打开 `/agents`，给每个角色代理设模型。角色列表见 [`omp.md`](pstack/docs/harness/omp.md) 的 Models 表。
4. 运行 `pstack/omp/bin/pstack-check load`。对每个 `extensions` 指向这份 checkout 的配置档，它用真实的 OMP 进程加载这棵目录，有扩展加载出错就判失败，并检查每个角色都有能回话的模型。
5. 可选：每天运行一次 `pstack/omp/bin/update-pstack`（我用 launchd 定在 9:30）。它更新脚本所在的这份 checkout，可用 `PSTACK_REPO` 指向别处。

## 使用

- `/poteto-mode <任务>`：开启模式，附上技能发出任务。`/poteto-mode off` 关闭。
- `alt+shift+o` 切换模式，不会立刻开始一轮对话，技能附在你的下一条消息上（`alt+shift+p` 是 OMP 自带的计划模式开关）。`omp --poteto` 启动时就开启。
- `/skill:poteto-grill <想法>` 把想法问成执行文档；`/skill:spec-to-poteto <文档>` 在独立的 worktree 和标签页里执行它。
- 其余 pstack 技能都用 `/skill:<名字>` 调用。生成目录里的 [README](harness/pstack-omp/README.md) 列出了全部技能和中文简介。

## 维护

手工只改 `pstack/omp/` 和 `pstack/docs/harness/omp.md`。`harness/pstack-omp/` 是生成的，其余都是上游文件。

```sh
bun test pstack/omp                          # 扩展和看守进程的单元测试
node pstack/omp/bin/generate-omp-tree.mjs    # 重新生成 harness/pstack-omp
pstack/omp/bin/pstack-check content          # 上游文件未改动，生成目录是最新的
pstack/omp/bin/pstack-check load             # 用真实 OMP 加载，覆盖每个配置档
```

## 局限

- 每日更新按 macOS 写：launchd 定时，失败时发系统通知。
- `spec-to-poteto` 依赖 Tern；没有 Tern，其余部分不受影响。
- 生成目录里的说明、技能和代理的简介是中文；上游的英文技能文件原样保留。
- 暂停清单护栏只覆盖有固定命令形态的几项；部署、删数据、给客户发消息，仍然靠 pstack 自己的指令约束。

## 许可

MIT。pstack 版权归 Lauren Tan，MIT（[`pstack/LICENSE`](pstack/LICENSE)）。OMP 适配层（`pstack/omp/` 和 `pstack/docs/harness/omp.md`）版权归 2026 Kaleb，MIT（[`LICENSE`](LICENSE)）。这个 fork 里的其他目录属于各自的插件，遵循各自的许可。
