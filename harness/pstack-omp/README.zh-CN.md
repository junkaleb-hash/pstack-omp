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

### 入口与配置

| 命令 | 简介 |
|---|---|
| `/poteto-mode` | 开启 poteto 的工作方式：回答简洁，按 playbook 派子代理，文字去掉 AI 腔，代码从简，做完必须验证。开启后整个会话有效，/poteto-mode off 关闭。 |
| `/skill:poteto-help` | 问 pstack 怎么配、/poteto-mode 怎么用、某件活该用哪个技能、playbook 或原则。在命令后面直接写问题。 |
| `/skill:setup-pstack` | 配置每个角色用哪个模型和推理档位。OMP 上写进 config.yml 的 task.agentModelOverrides，也就是 /agents 里每个代理的模型。 |

### 理解代码和来龙去脉

| 命令 | 简介 |
|---|---|
| `/skill:how` | 解释代码怎么工作：子系统架构、运行流程，以及某样东西该放在哪一层、归哪个包。派一个只读子代理一次摸清代码并写成讲解。poteto-mode 从 0.15.41 起不再自动调用它，现仅手动调用（或由 pstack-teach / poteto-grill 触发）。问“为什么”用 why。 |
| `/skill:why` | 查某件事为什么是现在这样：设计理由、当初的选择、回归原因、事后复盘、有数据撑腰的阈值。直接从引入和改动的提交与 PR 讨论里找依据，引用作者原话并标明推断。 |
| `/skill:pstack-teach` | 想真正弄懂一块工作时用。内部跑 how 和 why，把两边的结果合成一份让人看得懂的讲解。 |
| `/skill:recall` | 开工或接着做之前用。从你的聊天记录、当前状态和共享记录（用户反馈、以往的修复、事故）里还原你最近在做什么，交回一份简短的现状说明。 |

### 动手之前想清楚

| 命令 | 简介 |
|---|---|
| `/skill:poteto-grill` | 扩展附带，不属于原版 pstack。你带着一个还没想清楚的想法来，它像平常聊天一样陪你想，按五个模块（目标、什么算完成、证据、线索、限制）推进：你定做什么，怎么做留给 /poteto-mode，全程用你场景的例子说人话；前文已定、架构/多模型已调研出结论或没有真分叉的模块直接跳过，绝不问“上面几条认不认可”这类过场题；发现补丁自相矛盾会直接建议做架构设计。架构设计和多个模型（帮你想或帮你审）由你开口，点名了具体模型就直接跑。全定完后写成一份全是人话的 /poteto-mode 开场文档（每条完成配一条给你看的证据），过挑刺席并在最后统一核对一次。 |
| `/skill:spec-to-poteto` | 扩展附带，不属于原版 pstack。把确认好的结论（一份 .md 的绝对路径）交给独立 worktree 新窗口跑 /poteto-mode（同步本机规则与集成分支），自动挂起零 token Tern 监控，完成后唤醒主窗口核验并停下，等你说「可以合并」才合并、关标签删工作树；也能重开窗口。 |
| `/skill:sharpen` | 发出提示词之前用：先说顶尖专家会多做什么、从哪些原始材料入手、用什么方法、靠什么外部检查证明结果对，再把提示词改写得更深而不是更大（实验能验证的分叉要求先写原型实测并给推荐，只把产品偏好留给你）。只交回改写后的提示词，不动手做。 |
| `/skill:reframe` | 叫不出要做什么的专业名称、没法精准向代理提要求时用：从你的真实文件、代码和原话出发，描述含糊时先列 2 到 3 个可能的问题与区分信号并挑最可能的展开；再按影响排序给 8 到 12 个专业术语（附实测打开确认过的真实项目或论文链接），借 2 到 3 个相邻领域的解法并说清类比在哪里失效，点出盲区，最后用新术语重写你的描述。 |
| `/skill:in-your-own-words` | 让代理用自己的话复述它理解的目标和要解决的问题，用来核对它有没有理解错。 |
| `/skill:architect` | 写代码前先摸清会动到的系统，画两种结构（类型、函数签名、模块边界），挑每份数据只有一个地方管、每件事只有一种做法、调用方要知道得最少的那种；同一处补丁反复出现就重新设计。大的或有争议的设计改用 arena。 |
| `/skill:figure-it-out` | 没有现成 playbook 合适时用：大迁移、分好几块的大改动、你走开后回来审的活。它按任务定严谨程度，边提假设边验证，并记下每个决定。 |

### 多个模型一起做

| 命令 | 简介 |
|---|---|
| `/skill:arena` | 同一件事派几路候选各做一份，挑一份做底子，再把其他几份的长处嫁接进去。适合只做一次容易定错方向的产出。 |
| `/skill:interrogate` | 多个模型各从一个角度挑一份改动的毛病：对抗式评审、找盲区、压力测试。 |
| `/skill:swarm` | 把活铺给 N 个并行工人，收齐后汇成一份报告。适合大面积覆盖、竞速、轮番测试和探索。 |

### 写代码、测试与验证

| 命令 | 简介 |
|---|---|
| `/skill:pstack-tdd` | 先写会失败的测试再修。只在你明确要 TDD、失败测试或回归测试，或者 bug 有便宜的本地测试点时用；测试路径不清楚、代价高、偏集成时跳过。 |
| `/skill:blast-radius` | 改动上线前找出它可能在 diff 以外弄坏什么，并用运行真实代码来证明它安全，而不是写一段分析。适合你不放心的小改动。 |
| `/skill:benchmark-checklist` | 报告或依据一个性能数字行动之前先核查：瓶颈在哪、调优参数、上限、错误、能不能复现、和问题相不相关，以及要测的工作到底有没有发生。 |
| `/skill:create-verification-skill` | 给项目生成一个本地验证技能，像用户一样操作应用（界面、命令行或服务）来证明改动有效。不限语言和框架。 |
| `/skill:maintain-verification-skill` | 定期检查验证技能和功能清单是否还和代码对得上：按功能并行读源码，开一个真实会话把每个功能操作一遍，最多提一个修正 PR。 |
| `/skill:create-formal-verification-skill` | 给项目生成一个本地的形式化验证技能：找出最怕出 bug、测试又最难测全的代码（并发、重试、状态机、解析器、不安全代码），挑合适的工具在规定范围内证明它所有情况都对。不限语言。 |
| `/skill:maintain-formal-verification-skill` | 代码改过以后让形式化验证跟上：找出动过被验证代码的提交，按现在的代码更新模型、测试工具或要证明的性质，重跑，并说清每个失败是验证本身过时了还是代码真有 bug。 |
| `/skill:statechart` | 检查 TLA+ 模型或 Lean 4 证明并画成 Mermaid 图：TLA+ 用 TLC 检查规则，给出走到每个违规状态的最短路径，也能把一个 bug 画成一条状态路径；Lean 4 画出引理依赖图和证明树，标出未证完的缺口、失败的步骤、原生计算和自定义公理。TLA+ 第一次运行要联网安装 TLC 和 Java，Lean 需要 v4.34.1 工具链。 |
| `/skill:show-me-your-work` | 给长时间或无人看管的工作留一份决策记录：一个 TSV 日志，每个决定一行（做了什么、为什么、证据、结果）。默认只放本地，要别人审时再提交。 |
| `/skill:typescript-best-practices` | TypeScript 规范。在 Cursor 里编辑 .ts、.tsx 文件时自动载入；OMP 里要你点名才用。 |
| `/skill:make-bot-ui` | 做一个通过 webhook 唤醒 Grok Bot 的自定义界面（页面、看板、按钮）时用，包括让用户提供 webhook 发送密钥、通过 Tailscale 对外开放这个界面。 |

### 文字与沟通

| 命令 | 简介 |
|---|---|
| `/skill:unslop` | 去掉文字里的 AI 腔。 |
| `/skill:technical-writing` | 分层的技术写作标准：Diátaxis 结构、Google 开发者文档的句式、STE 指令规则、Global English 语法。写或审文档、RFC、README、PR 说明、提交信息时用。 |
| `/skill:bro` | 把上一条消息改写成大白话，不用行话。 |
| `/skill:ketchup` | 用几句白话和小图告诉你，你上一条消息之后这个会话里发生了什么；每件要你拿主意的事都附上刚好够用的背景。 |
| `/skill:ketchup-video` | 像 /ketchup 那样帮你补上进度，但把发生了什么做成一段带字幕的幻灯片短视频，等你拿主意的事写在视频下面。 |
| `/skill:no-comments` | 派 Comment Sicko 审查注释，修掉认可的问题；注释里声称的约束，能改成代码检查的就提出来。 |

### 复盘与持续改进

| 命令 | 简介 |
|---|---|
| `/skill:reflect` | 会话结束后复盘：自己读完对话记录，只留半年后还成立、能改变以后做法的教训，落到这次用过的技能上，按采纳、不采纳、待办列给你，你批准后才改；能写成检查的放进待办。 |
| `/skill:correct` | 找出代理在这个仓库里反复犯的错，让它再也犯不了：先试架构，再试类型，再试一条报错就写明怎么改的 lint，再试测试，最后才写文档。每道检查都要在一次真实的旧错误上证明会报错。 |
| `/skill:no-prose` | 审查给代理看的散文（AGENTS.md、规则、技能、架构文档）：能写成代码、类型、lint 或测试的就改成检查并删掉原文，已被检查覆盖的直接删；剩下的跑三组盲测消融，没达到预先定好标准的一律删。 |
| `/skill:automate-me` | 把你的工作习惯写成你个人的 -mode 技能，或者更新它；可以从最近的对话记录里取新证据。 |

### 原则（poteto-mode 自动套用，也可以点名）

| 命令 | 简介 |
|---|---|
| `/skill:principle-attack-the-premise` | 同一个前提下的两次以上修复都没过同一道关时适用：先把这个前提写下来直接验证，再写下一个修复。 |
| `/skill:principle-boundary-discipline` | 接校验、错误处理或框架适配时适用：把防护集中在系统边界（命令行、配置、网络、外部 API），内部信任类型，业务逻辑写成纯函数。 |
| `/skill:principle-build-the-lever` | 任何不简单的活都适用：做一个能完成或证明它的工具（codemod、脚本、生成器、子代理照着做的技能），不要手工做。这个工具就是审阅者能重跑的产物。 |
| `/skill:principle-encode-lessons-in-structure` | 发现自己第二次写同一条指示，或同一个纠正反复出现时适用：把规则做成 lint、元数据标记、运行时检查或脚本，不要再加文字。 |
| `/skill:principle-exhaust-the-design-space` | 遇到代码库里没有先例的新交互或架构决定时适用：先做 2 到 3 个相互竞争的原型并排比较，再定下来。 |
| `/skill:principle-experience-first` | 出现产品、体验或功能范围的取舍时适用：选让用户满意的，不选实现方便的；宁可少做几个打磨好的功能。 |
| `/skill:principle-explain-the-number` | 相信、报告或依据一个测出来的数字（加速、回归、吞吐、延迟、评测结果）行动之前适用：找出限制它的因素，排除它测的其实是别的东西。 |
| `/skill:principle-fix-root-causes` | 调试时适用：把每个症状追到系统最早出错的地方，在那里修。只有防护处理的状态本来就合法时，加防护才算修复。 |
| `/skill:principle-foundational-thinking` | 写逻辑之前适用：先选好核心类型和数据结构，排好搭骨架和做功能的先后，弄清并发的各方共享什么。数据结构对了，后面的代码自然清楚。 |
| `/skill:principle-guard-the-context-window` | 上下文快满时适用（大输出、长文件、重复读取、规划铺开）：把大块内容交给子代理，主线程只留摘要。 |
| `/skill:principle-laziness-protocol` | 重构、评估 diff 大小，或者想加抽象、分层、层层传参时适用：偏向删除，选能解决问题的最小改动。 |
| `/skill:principle-make-operations-idempotent` | 设计会遇到崩溃、重启、重试的命令、生命周期步骤或处理循环时适用：不管之前跑到哪一半，结果都一样。 |
| `/skill:principle-migrate-callers-then-delete-legacy-apis` | 引入新的内部 API 而旧调用方还在时适用：同一轮里迁完调用方、删掉旧 API，不留兼容层。 |
| `/skill:principle-minimize-reader-load` | 审阅或整理难以追踪的代码时适用：数一数从问题到答案隔了几层、读者要在脑子里记多少隐藏状态；合掉只有一个调用方的包装，缩小可变状态的范围。 |
| `/skill:principle-model-the-domain` | 写有状态的逻辑，或者代码分支很多、同一种数据形状的假设在多个文件里重复时适用：用数据结构表达真实的领域，比如用状态机代替零散的布尔值，用带类型的模型代替松散的参数。 |
| `/skill:principle-never-block-on-the-human` | 想问“要不要做 X”而这件事可以撤回时适用：先做，再给结果和理由。强推、删生产数据、对外发消息这类撤不回的操作仍要先确认。 |
| `/skill:principle-outcome-oriented-execution` | 有明确阶段划分的重写和迁移中适用：直奔目标架构，不为中间状态写用完就扔的兼容代码。 |
| `/skill:principle-prove-it-works` | 做完一件事、宣布完成之前适用：对着真实产物验证（运行功能、读实际的值、看 diff），不靠替代指标、自我报告或“能编译”。 |
| `/skill:principle-redesign-from-first-principles` | 把新需求并进现有设计时适用：不在旧设计上打补丁，假设这个需求从一开始就在，重新设计，再分步交付。 |
| `/skill:principle-separate-before-serializing-shared-state` | 多个并发方可能写同一个文件、分支、键或状态对象时适用：先消除共享；只有“只有一个写入方”真是必须的约束时，才从结构上把写入排成队。 |
| `/skill:principle-sequence-verifiable-units` | 多步的活（批量修改、迁移、一串相似的编辑）以及提交和 PR 的排法都适用：拆成每步结束都能验证的小单元，验完一步再做下一步，交付顺序本身就能向审阅者证明它对。 |
| `/skill:principle-subtract-before-you-add` | 安排新增、重构或重写的先后时适用：先删死代码、多余的校验和残留引用，再在更简单的基础上加东西。 |
| `/skill:principle-test-behavior-not-implementation` | 写、改或保留测试时适用：断言代码使用者能观察到的行为，让测试在行为坏掉时失败，只改内部实现时照样通过。 |
| `/skill:principle-type-system-discipline` | 设计类型、审函数签名，或用任何静态类型语言写代码时适用：让非法状态写不出来，给有业务含义的基本类型加标记，在边界解析外部数据，穷尽所有分支，从权威的 schema 推导类型。 |

## 子代理角色

原版 pstack 每次派活由主会话直接传模型。OMP 默认关闭按次传模型（`task.perCallModel`），模型绑在代理名上，因此这里按角色表拆成独立代理：各角色按上游派发形态继承 `poteto-agent`、`poteto-task`、`poteto-readonly` 或 `comment-sicko` 定义，其中 `poteto-independent-reviewer` 使用独立的完整审查定义。

用 `/skill:setup-pstack` 可以按 `omp models` 一次性配齐全部角色，也可以随时在 `/agents` 里单独改，配置保存在 `~/.omp/agent/config.yml` 的 `task.agentModelOverrides`。未设模型的辅助代理会跟随派它的会话。

| 代理 | 简介 |
|---|---|
| `poteto-agent` | pstack 原版 poteto-agent：/poteto-mode 的写代码帮手，只在活不属于任何角色时派；开工前先整份读 poteto-mode。 |
| `poteto-task` | pstack 原版没指定角色的通用派活（generalPurpose），能读写文件。 |
| `poteto-readonly` | pstack 原版没指定角色的只读派活（generalPurpose + readonly），只读不改文件；用于小的只读杂活，如比对、按清单核对、查事实。整份 diff 或分支的独立评审用 poteto-independent-reviewer。 |
| `poteto-feature` | pstack 原版「feature, refactoring」：按 Feature playbook 写新功能、改行为、做重构。 |
| `poteto-bug-fix` | pstack 原版「bug-fix」：按 Bug-fix playbook 复现问题、找根因、修 bug。 |
| `poteto-perf-issue` | pstack 原版「perf-issue」：按性能 playbook 测量、定位并修性能问题。 |
| `poteto-hillclimb` | pstack 原版「hillclimb」：围着一个指标反复改、测、留最好的结果（爬分）。 |
| `poteto-judgment` | pstack 原版「judgment and prose」：要拿主意或写文字的活，如文档、方案、PR 说明。 |
| `poteto-explorer` | OMP 拆出的代码探索只读席：供手动 /skill:how、/skill:pstack-teach（内部调 how）以及 poteto-grill 摸底使用（poteto-mode 已不再自动调 how，why 也不再派子代理），与只读杂活的 poteto-readonly、独立评审的 poteto-independent-reviewer 分开配模型。只读。 |
| `poteto-runner-claude` | pstack 原版「arena runners」Claude 席：/arena 里和另两家各自独立做同一份候选。 |
| `poteto-runner-gpt` | pstack 原版「arena runners」GPT 席：/arena 里和另两家各自独立做同一份候选。 |
| `poteto-runner-gemini` | pstack 原版「arena runners」Gemini 席：/arena 里和另两家各自独立做同一份候选。 |
| `poteto-reviewer-claude` | pstack 原版「interrogate reviewers, arena cross-judge pool」Claude 席：/interrogate 里挑刺评审，/arena 里给别家候选当交叉裁判。只读。 |
| `poteto-reviewer-gpt` | pstack 原版「interrogate reviewers, arena cross-judge pool」GPT 席：/interrogate 里挑刺评审，/arena 里给别家候选当交叉裁判。只读。 |
| `poteto-reviewer-gemini` | pstack 原版「interrogate reviewers, arena cross-judge pool」Gemini 席：/interrogate 里挑刺评审，/arena 里给别家候选当交叉裁判。只读。 |
| `poteto-swarm-worker` | pstack 原版「swarm workers」：/swarm 并行铺开的工人，各做一片互不相干的活；/poteto-mode 派人验证时也用它。 |
| `comment-sicko` | pstack 原版 Comment Sicko：/no-comments 派出的注释审查员，专挑多余注释和绕路代码。 |
| `poteto-escalation` | pstack 失败升级席：按原版失败升级规则，同一项验收被原执行角色连续两次修不过、主窗口验过前提后接手，能改代码；模型在 /agents 里配。 |
| `poteto-fable` | pstack 原版「Fable 5.2 例外」升级席：前一级升级席也连续两次修不过，或你点名用 Fable 时接手，能改代码。 |
| `poteto-grill-critic` | OMP 加的 poteto-grill 挑刺席：文档给你看之前对照你的原话，查有没有漏掉、改掉或多加的内容。只读；模型在 /agents 里固定。 |
| `poteto-independent-reviewer` | OMP 加的独立评审席，代替 Cursor 的异步代码审查机器人 Bugbot：一段实现做完后在后台独立开审，默认不挡住主流程，未强耦合的 todo 照常往前推（传入明确提交区间防止后续改动串味）；仅在强耦合下游或合并、提 PR、收尾前等待结果。审查结果异步回传后，按实情判真伪，确认有问题再派全新修复子代理处理。固定交回结构化结论（correct/incorrect + P0 至 P3 问题清单）。只读；小的比对、核对、查事实用 poteto-readonly。 |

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
