# pstack（OMP 版）技能与代理手册

[English](README.md) | [日本語](README.ja.md) | 中文 · [总览与安装](../../pstack/omp/README.zh-CN.md)

这个文件由脚本自动生成，不要手改。如需修改，请编辑 `pstack/omp/harness-readme.zh.md`（以及 `summaries-zh.json`），再运行 `node pstack/omp/bin/generate-omp-tree.mjs` 并提交。OMP 通过 `~/.omp/agent/config.yml` 加载本目录：`extensions` 指向本目录（含扩展与子代理），`skills.customDirectories` 指向本目录的 `skills/`。

pstack 是 Lauren Tan（poteto）为 Cursor 编写的工程工作流，上游位于 `github.com/cursor/plugins` 的 `pstack/` 目录。本目录是其 OMP 运行树，上游技能正文一字未改。生成脚本只额外做五件事：在技能开头补一行“先读 OMP 适配说明”，把两个冲突技能名改写为 OMP 可调用名，给 OMP 选择器写入技能与代理的中文简介，按角色表生成子代理，以及放入本仓库附带的扩展技能（源文件位于 `pstack/omp/skills/`）。

## 怎么开始

1. 首次使用先运行 `/skill:setup-pstack`，它会自动读取你本机 `omp models` 里的可用模型，帮你配齐全部 18 个角色代理（也可以随时在 `/agents` 里手动调整）。

2. 输入 `/poteto-mode` 开启模式。整个会话都会按 pstack 工作流运行，`/poteto-mode off` 关闭。

3. 开启后直接说你要做什么。playbook 会自己决定调用哪些技能、派哪些子代理，不需要在提示词里手动排顺序；只有在你想覆盖某个默认选择时才点名技能。

4. 不确定该用哪个技能时，输入 `/skill:poteto-help <你的问题>`。

5. 其他技能统一写成 `/skill:<名字>`。其中 `tdd` 和 `teach` 在这里改名为 `pstack-tdd` 和 `pstack-teach`，把原名留给 Matt Pocock 的同名技能。

6. 除 `setup-pstack` 外，其余技能都设为“仅手动调用”，模型不会按话题自己触发，因此不会出现在默认技能列表里，这是正常的。

日常最值得养成的习惯：开工前 `/skill:recall` + `/skill:sharpen`，做完 `/skill:reflect`，同一种错犯两次就用 `/skill:correct`。

## 开关、状态和安全护栏

1. **状态标记**：`poteto-mode` 开着时，窗口底部状态栏显示 `poteto-mode`，关闭即消失。切换会话、切分支或恢复旧会话时会按分支记录自动恢复。

2. **快捷键 `Option+Shift+O`（Linux/Windows 为 `Alt+Shift+O`）**：一键开关 `poteto-mode`。开启时不立刻发起对话，技能会随你下一条消息一起带上；关闭等价于 `/poteto-mode off`。（`Option+Shift+P` / `Alt+Shift+P` 被 OMP 自带的计划模式占用。）

3. **启动参数 `omp --poteto`**：新开窗口时直接开启 `poteto-mode`，效果等同按快捷键，接回旧会话（`--resume`）时同样生效。

4. **忙碌时排队**：代理正在跑当前这一轮时输入 `/poteto-mode <任务>`，任务会排在当前轮次之后，轮到它时连同技能一起送达，不会打断正在跑的这一轮，也不会多出一条只有技能没有任务的空轮。空闲时照常立刻发出。

5. **暂停清单安全护栏**：上游 `poteto-mode` 规定几类不可逆操作必须先停下来问你。其中有固定命令形态的高危操作由扩展在 `bash` 工具层直接拦截（与 `/poteto-mode` 同入口加载，加载出错时 `/poteto-mode` 会一起失败，发布检查能立刻抓到）：
   - 强制推送（`-f`、`--force`、`--force-with-lease`、`+分支`、`:` 或 `+:`、`--all` / `--mirror` 加强推）到受保护分支（`main`、`master`、`trunk` 以及远程默认分支）。
   - 没写分支名的推送按 git 实际会推的目标判断：先看 `remote.<名字>.push`，再看 `push.default`（`simple`、`current`、`upstream`、`matching`、`nothing`），远程名按 `branch.<当前>.pushRemote`、`remote.pushDefault`、`branch.<当前>.remote` 顺序解析。配置里带 `+` 同样按强推处理。
   - 删除受保护的远程分支（`git push origin :main`、`--delete`、`-d`）以及 `gh repo delete`。
   - 核实不了就默认拦下：查不到远程默认分支（`refs/remotes/<远程>/HEAD` 未设置、超时或报错）、算不出推送目标或读不出配置时，所有强推和删除一律弹窗确认。单次工具调用的 git 查询总预算 3 秒，超时视作查不到。
   - `git push --dry-run`（`-n`）不会写远端，不拦；here-doc（`<<EOF`）正文视作数据，不按命令拦。
   - 主窗口会弹确认框写明命令与原因，点同意只放行这一次；子代理和无界面窗口一律拦下并回报 `BLOCKED`。
   - 仅在 pstack 范围内生效（开了 `poteto-mode` 的窗口、手动附带 pstack 技能的窗口、pstack 子代理），不影响普通会话。
   - 边界：部署上线、删业务数据、对外发消息没有统一命令形态，仍靠 pstack 规则约束；`cd 目录 && git push`、git 别名和 shell 变量也无法静态穿透。

## 全部技能

{{skills}}

## 子代理角色

原版 pstack 每次派活由主会话直接传模型。OMP 默认关闭按次传模型（`task.perCallModel`），模型绑在代理名上，因此这里按角色表拆成独立代理：各角色按上游派发形态继承 `poteto-agent`、`poteto-task`、`poteto-readonly` 或 `comment-sicko` 定义，其中 `poteto-independent-reviewer` 使用独立的完整审查定义。

用 `/skill:setup-pstack` 可以按 `omp models` 一次性配齐全部角色，也可以随时在 `/agents` 里单独改，配置保存在 `~/.omp/agent/config.yml` 的 `task.agentModelOverrides`。未设模型的辅助代理会跟随派它的会话。

{{agents}}

## 扩展附带技能（可选）：poteto-grill

本技能为仓库附带，不属于原版 pstack（源文件在 `pstack/omp/skills/poteto-grill/`）。只想用纯原版 pstack 的用户把它加入 `skills.ignoredSkills` 或不手动调用即可。

pstack 的流程又深又长，想法还模糊时直接开工，AI 很容易自己脑补一路跑偏。`poteto-grill` 在开工前先像聊天一样把需求问透、对齐到 Lauren 的技能要求，最后交出一份 `/poteto-mode` 能直接执行的文档。

1. 输入 `/skill:poteto-grill <想法>`。开头叫、聊到一半再叫都可以。

2. 按顺序梳理五个模块：目标、什么算完成、证据、线索、限制。谈 A 时冒出 B 的信息先记下，后面改了前面的就回头同步。已经说清或架构/多模型调研已敲定的结论直接算定，不走过场复问；没有真分叉的模块直接推进，全部清楚就直接出稿。

3. 目标还模糊时先给思路，必要时做调研或小样验证，再一起收拢成一个明确目标。

4. 每轮回复分三段：当前模块、它的理解与看法、只在真有分叉时才列问题（一次最多 5 题，编号带推荐，只问选 A 和选 B 会做成两件不同事的真问题）。

5. 让你查的事它会自己去查、对着代码和数据验真，不拿半成品让你判对错；发现局部打补丁会前后矛盾时直接点破并建议先做架构设计。

6. 证据与线索在对话里已经说清就直接收进去。前文没提验证方式时按任务列出 2–4 种合适证据并推荐一种，每条“什么算完成”都配上给你看的证据，这轮验不了的直接写明；线索只记你说的事实和你让查的结果，没有就写“没有”。

7. 你定“做什么”（做成什么样、什么算完成、给你看什么证据、红线）；“怎么做”留给 `/poteto-mode`：`poteto-grill` 不拿技术问题问你，也不在文档里替它先定，只有会改变你能得到什么的技术问题才去查清、用人话告诉你。会话里人话在前、技术在后，界面画内联 SVG，流程画 Mermaid。

8. 架构设计与多模型协作默认由你开口触发：
   - 架构设计走原版 `architect`（必要时走 `arena` 跑多份方案；在 `poteto-grill` 阶段跑多份候选默认由主窗口直接打分合稿，除非你指定独立裁判）。
   - 多个模型支持“帮你想”（三家只读席 `poteto-reviewer-claude` / `poteto-reviewer-gpt` / `poteto-reviewer-gemini` 各想各的并分开展示）和“帮你审”（三家各自按代码/数据/原话找问题，点头前不改文档）。

9. 五个模块定完后，写成一份给 `/poteto-mode` 的开场文档：正文全是人话、用你自己的词，每条“什么算完成”下面跟着给你看的证据；路径、版本号这类精确出处只放在文末的线索细节里，不算要求。文档存入会话目录 `local://<名字>.md` 并给出绝对路径，不往仓库乱写 spec 或 ADR。

10. 交稿前把你的原话存档，派固定只读挑刺席 `poteto-grill-critic` 核对有没有漏需求、改歪目标、自相矛盾，或混进你读不懂的技术条目。确认时直接给你看文档原文，并合并启动确认：你点头就立刻交给 `spec-to-poteto` 在独立 worktree 新窗口开跑（除非你点名在当前窗口做或直接开 PR/MR）。

11. 如果上游未来也加了同名技能 `poteto-grill`，生成脚本会直接报错，不会静默覆盖。

## 扩展附带技能（可选）：spec-to-poteto

本技能为仓库附带，不属于原版 pstack（源文件在 `pstack/omp/skills/spec-to-poteto/`），依赖 Tern 终端。把确认好的执行文档丢进独立 git worktree（`worktrees/<名字>`）和新的 Tern 标签页里跑 `/poteto-mode`，配合零 token 看守脚本实现自动唤醒、核验和重开；合进集成分支只等你说「可以合并」。也很方便外部 bot 通过 CLI 远程触发和监控。

| 命令 | 作用 |
|---|---|
| `/skill:spec-to-poteto <结论的绝对路径> [补充的话]` | 建 worktree、同步本地规则、开新 Tern 标签发 `/poteto-mode` 并挂零 token 监控 |
| `/skill:spec-to-poteto 核验 [名字]` | 核对窗口做完没有、改动和证据，汇报后停下，不合并 |
| `/skill:spec-to-poteto 回收 [名字]`（或 `可以合并`） | 你说了才做：按记录的集成分支合并，停看守、关标签并删 worktree |
| `/skill:spec-to-poteto 重开 [名字]` | 在同一标签里退出 OMP 并 `--resume` 接回原会话，用于加载新扩展或恢复界面 |

核验、回收和重开省略名字时，会按 `git worktree list` 列出每个 worktree 的分支、状态和提交数供你选择。

1. **开窗**：取文档文件名作任务名，确保 `/worktrees/` 已被忽略，记录集成分支（`branch.<name>.poteto-base`），同步本地排除/`skip-worktree` 规则文件进新 worktree，用与当前窗口一致的启动器开标签发出 `/poteto-mode` 指令（`~/.omp/agent/exec-window.yml` 存在时以 `--config` 叠加给工作窗口，只想在执行窗口生效的设置写在这里），同时挂起脱离会话的零 token 看守脚本（PID 和日志在 `<git-common-dir>/poteto-watch/<name>.{pid,log}`）。默认本地提交待回收、截图录屏存到文档旁的 `<名字>-artifacts/`（明确要求开 PR/MR 时才推送建单）。工作窗口完成时，看守等主窗口空闲自动唤醒它核验；停在问答框或退出时唤醒它转告你。加 `--no-watch` 可关监控。

2. **核验**：确认窗口空闲、验收通过、改动都已提交且无大文件混入，列出提交、改动范围和证据后停下，等你说「可以合并」；不合并、不关标签。

3. **回收**（你说「回收」或「可以合并」才做）：再确认一次空闲和验收，清掉同步进去的规则文件；如产物落在了工作树里则先拷到 `<名字>-artifacts/`，再按记录的集成分支和仓库规则合并，最后停看守、关标签、删 worktree。窗口里子代理并回窗口自己的分支不受这道门限制。

4. **重开**：确认空闲后停旧看守，发 `/exit`，再用同一启动器加 `--resume` 接回并重挂看守。

5. 上游若新增同名技能 `spec-to-poteto`，生成脚本会直接报错，不会静默覆盖。

## 更新与维护者自动同步（可选，macOS）

克隆独立公开仓库 `pstack-omp` 的普通用户只需执行 `git pull`，就能同步拿到经过验收的上游与 OMP 适配层更新。直接对接 `cursor/plugins` 的维护者可用 macOS launchd 定时运行 `pstack/omp/bin/watch-upstream`（发现上游更新后在独立 worktree 自动拉起 Tern + OMP `poteto-mode` 检查适配，再经 `finalize-pstack-sync` 与 `publish-standalone` 自动发布），或使用轻量日更脚本 `pstack/omp/bin/update-pstack`（日志建议存放在 `~/.omp/agent/logs/`）：

1. 拉取上游后在临时副本里合并、重新生成目录，并拉起真实 OMP 做加载检查（读取 stderr，扩展加载出错即判失败）。全部通过才快进日常目录；失败时日常目录保持不动并弹系统通知。

2. 若 `skills.includeSkills` 为空则全部技能自动可见；若使用了白名单，脚本会把上游新增技能补进去（尚未补中文简介的新技能暂用英文简介并在通知里列出）。若写入白名单失败，已验过的目录不回滚，通知会提示手动补齐。

3. 自动扫描 `default` 及 `~/.omp/profiles/` 下所有 `extensions` 指向本仓库的配置档，核对角色模型配置并提醒未配模型的角色或上游新增/退役角色线；只修改 `default` 的白名单，不改其他配置档。

4. 默认更新脚本所在仓库（取 `realpath`，经软链调用也指向真身），可用环境变量 `PSTACK_REPO` 覆盖。所有内部 `omp` 调用均显式带 `--profile=default`，防止从命名配置档手动运行时误改该配置档。

5. `pstack-check load` 默认检查全部指向本仓库的配置档，可用 `--profile <名字>` 指定单个，或用 `PSTACK_PROFILES=a,b` 限定范围。没有任何配置档指向本仓库时输出“未验证”并返回非零。

6. 日常检出目录有未提交的本地修改时，更新前会先由 `pstack/omp/bin/adopt-local-edits` 收进源文件提交（仅收 `pstack/omp/`、`pstack/docs/harness/omp.md` 和 `harness/pstack-omp/`，并在收拢后重跑生成与 content 校验）。若触及上游文件或无法归位，当天跳过并弹通知说明文件列表。
