# pstack（OMP 版）スキル・エージェントハンドブック

[English](README.md) | 日本語 | [中文](README.zh-CN.md) · [概要とインストール](../../pstack/omp/README.ja.md)

このファイルはスクリプトで自動生成されています。直接編集しないでください。変更する場合は `pstack/omp/harness-readme.ja.md`（および `summaries-ja.json`）を編集し、`node pstack/omp/bin/generate-omp-tree.mjs` を実行してコミットしてください。OMP は `~/.omp/agent/config.yml` からこのディレクトリを読み込みます（`extensions` に本ディレクトリ、`skills.customDirectories` に `skills/` を指定）。

pstack は Lauren Tan（poteto）が Cursor 向けに書いたエンジニアリングワークフロー（`github.com/cursor/plugins` の `pstack/`）です。本ディレクトリはその OMP 実行ツリーで、アップストリームのスキル本文は 1 バイトも変更していません。生成スクリプトが行う追加処理は 5 点だけです：各スキル先頭に「OMP アダプタを読む」1 行を補う、競合する 2 スキル名をリネームする、OMP ピッカー向けの中国語サマリーを付与する、Models 表からロール別サブエージェントを生成する、そして同梱の拡張スキル（`pstack/omp/skills/`）を配置する。

## はじめ方

1. まず `/skill:setup-pstack` を実行します。ローカルの `omp models` から利用可能なモデルを検出し、全 18 ロールのモデル設定を対話で完了できます（`/agents` からいつでも個別調整できます）。

2. `/poteto-mode` でモードをオンにします。セッション全体が pstack ワークフローで動き、`/poteto-mode off` で終了します。

3. オンにしたらやりたいことをそのまま伝えてください。適切なプレイブックが使うスキルやサブエージェントを自動で判断するため、デフォルトを上書きしたい場合以外はスキル順を指示する必要はありません。

4. どのスキルを使えばいいか迷ったら `/skill:poteto-help <質問>` を実行します。

5. その他のスキルは `/skill:<名前>` で呼び出します。`tdd` と `teach` は Matt Pocock の同名スキルと衝突しないよう、`pstack-tdd` / `pstack-teach` にリネームしています。

6. `setup-pstack` 以外はすべて手動起動専用（`disable-model-invocation: true`）のため、モデルが話題だけで自動発動することはなく、デフォルトのスキル一覧にも並びません。これは仕様です。

普段づかいで効く習慣：着手前に `/skill:recall` + `/skill:sharpen`、完了後に `/skill:reflect`、同じミスを 2 回したら `/skill:correct`。

## モード操作と一時停止安全ゲート

1. **ステータス表示：** `poteto-mode` がオンの間、画面下部ステータスバーに `poteto-mode` が表示され、オフで消えます。セッション切替・ブランチ切替・再開時もブランチ履歴に応じて自動復元されます。

2. **ショートカット `Option+Shift+O`（Linux/Windows は `Alt+Shift+O`）：** ターンを消費せず `poteto-mode` を切り替えます。オンにすると次のメッセージに自動でスキルが添付され、オフは `/poteto-mode off` と同じです。（`Option+Shift+P` / `Alt+Shift+P` は OMP 標準のプランモードが使用。）

3. **起動フラグ `omp --poteto`：** 新規ウィンドウや `--resume` での再開時に最初から `poteto-mode` をオンにします。動作はショートカットと同じです。

4. **実行中のキュー投入：** エージェントがターン実行中に `/poteto-mode <タスク>` を送ると、現在のターンを中断せず後続キューに積み、順番が来たときにスキル付きで送ります。スキルだけの空ターンは作られません。待機中なら即座に送信されます。

5. **一時停止リスト安全ゲート：** アップストリームの `poteto-mode` は不可逆な操作の前に確認を求めています。定型コマンド形態を持つ高リスク操作は拡張が `bash` ツール層で直接ブロックします（`/poteto-mode` と同じ入口から読み込まれるため、ロード異常があれば `/poteto-mode` ごと検出されます）：
   - 保護ブランチ（`main`・`master`・`trunk` およびリモートのデフォルトブランチ）への強制プッシュ（`-f`、`--force`、`--force-with-lease`、`+branch`、`:` / `+:`、`--all` / `--mirror` での強制プッシュ）。
   - ブランチ名省略の `git push` も git の実挙動に従って送り先を解決します（`remote.<name>.push` → `push.default`、リモート名は `branch.<current>.pushRemote` → `remote.pushDefault` → `branch.<current>.remote` の順）。`+` 付き refspec も強制プッシュ扱いです。
   - 保護されたリモートブランチの削除（`git push origin :main`、`--delete`、`-d`）および `gh repo delete`。
   - 確認不能時は安全側で停止：リモートデフォルトブランチ（`refs/remotes/<remote>/HEAD`）未設定、git 照会のタイムアウト（1 ツール呼び出しあたり上限 3 秒）、送信先解決失敗のときは、すべての強制プッシュと削除で確認ダイアログを出します。
   - `git push --dry-run`（`-n`）はリモートへ書き込まないため許可します。here-doc（`<<EOF`）の中身はデータ扱いとしコマンド誤検知しません。
   - 対話メインウィンドウではコマンドと理由を示して確認を求め、許可は当該 1 回限り有効です。サブエージェントやヘッドレスウィンドウでは常にブロックし `BLOCKED` を返します。
   - pstack スコープ内（`poteto-mode` オン、pstack スキル手動添付中、pstack サブエージェント）でのみ動作し、通常セッションには影響しません。
   - 境界：本番デプロイ・業務データ削除・外部メッセージ送信は定型 CLI 形態を持たないため pstack のルール運用に依存します。`cd dir && git push`、git エイリアス、シェル変数展開も静的解析の対象外です。

## 全スキル一覧

### エントリーと初期設定

| コマンド | 概要 |
|---|---|
| `/poteto-mode` | poteto スタイルを有効化：簡潔な回答、プレイブックに基づくサブエージェント運用、AI 臭のない文章、シンプルなコード、実測検証を徹底します。/poteto-mode off で終了。 |
| `/skill:poteto-help` | pstack の設定方法、/poteto-mode の使い方、どのスキル・プレイブック・原則を使うべきかを質問します。 |
| `/skill:setup-pstack` | `omp models` から利用可能なモデルを検出し、全 18 ロールのモデルと推論レベルを `config.yml` の `task.agentModelOverrides`（`/agents`）に一括設定します。 |

### コード理解と背景調査

| コマンド | 概要 |
|---|---|
| `/skill:how` | コードの仕組み（アーキテクチャ・実行フロー・配置レイヤー）を読み取り専用サブエージェント 1 体で調査して解説します。poteto-mode は 0.15.41 から自動呼び出しせず、手動実行または pstack-teach / poteto-grill から利用します。理由は why を使用。 |
| `/skill:why` | 設計理由・過去の選択・リグレッションの原因・ポストモーテム・閾値の根拠を、コミットや PR 議論などの一次記録から引用付きで調べます。 |
| `/skill:pstack-teach` | コードや変更を本質から理解したいときに使います。内部で how と why を実行し、1 つの分かりやすい解説にまとめます（OMP では /skill:pstack-teach）。 |
| `/skill:recall` | 作業開始や再開前に、チャット履歴・現在状態・共有記録（不具合報告・過去の修正・障害）から直近の文脈を簡潔に復元します。 |

### 実装前の設計・要件整理

| コマンド | 概要 |
|---|---|
| `/skill:poteto-grill` | 拡張同梱（アップストリーム外）。曖昧なアイデアを 5 モジュール（目標・完了条件・証拠・手がかり・制約）で対話整理し、poteto-grill-critic でズレを検査したうえで、完了条件ごとに見せる証拠を添えた平易な /poteto-mode 向けブリーフを作成します。 |
| `/skill:spec-to-poteto` | 拡張同梱（アップストリーム外・Tern 必須）。確定ブリーフを独立 git worktree と Tern タブの /poteto-mode に渡し、ゼロトークン監視で完了後に検証して止まり、「可以合并」と言われてからマージ・片付けを行います。再開にも対応します。 |
| `/skill:sharpen` | プロンプト送信前に使います。一流の専門家が追加で見る観点・一次資料・手法・外部検証を整理し、範囲を広げず深める形でプロンプトを書き直します（実装は行いません）。 |
| `/skill:reframe` | やりたいことを的確に指す専門用語が分からないときに使います。実ファイルと発言から候補となる問題と用語・隣接分野の解法・盲点を提示し、専門用語で依頼文を書き直します。 |
| `/skill:in-your-own-words` | エージェントが理解した目標と課題を自分の言葉で言い直させ、認識のズレを確認します。 |
| `/skill:architect` | 実装前に影響範囲を辿り、2 つの構造案（型・関数シグネチャ・モジュール境界）を描いて、状態の一元管理と呼び出し元の単純さが最も優れる案を選びます。大規模・論争のある設計は arena へ。 |
| `/skill:figure-it-out` | 既存のプレイブックに収まらない大規模移行・横断変更・長時間無人作業向け。タスクに応じた厳密さで仮説検証ループを回し、意思決定を記録します。 |

### マルチモデル協調

| コマンド | 概要 |
|---|---|
| `/skill:arena` | 同じ課題に対して複数モデルが独立に候補を作成し、最良のベースを選んだうえで他候補の強みを統合します。 |
| `/skill:interrogate` | 複数モデルが異なる角度から変更や設計の穴を突く敵対的レビュー。実際に再現・証明できた指摘だけを採用します。 |
| `/skill:swarm` | N 体の並列ワーカーに作業を配り、結果を 1 本のレポートに集約します。網羅調査・並列テスト・探索向け。 |

### 実装・テスト・検証

| コマンド | 概要 |
|---|---|
| `/skill:pstack-tdd` | 失敗するテストを先に書いてから修正します。明示的な TDD や低コストなローカル回帰テストに向く場合に使用（OMP では /skill:pstack-tdd）。 |
| `/skill:blast-radius` | リリース前に diff 外で壊し得る箇所を洗い出し、推測ではなく実際のコード実行で安全性を証明します。 |
| `/skill:benchmark-checklist` | 性能数値を報告・判断材料にする前の点検表：ボトルネック・調整パラメータ・上限・誤差・再現性・本当に測りたい処理が走っているかを確認します。 |
| `/skill:create-verification-skill` | ユーザーと同じ操作（UI・CLI・サービス）で変更を実証するプロジェクト固有の検証スキルを生成します。 |
| `/skill:maintain-verification-skill` | 検証スキルと機能一覧が最新コードと噛み合っているかを定期点検し、必要なら修正 PR を 1 本まとめます。 |
| `/skill:create-formal-verification-skill` | テストで網羅しにくい並行処理・リトライ・状態遷移・パーサなどを対象に、プロジェクト固有の形式検証スキルを生成します。 |
| `/skill:maintain-formal-verification-skill` | コード変更に合わせて形式検証モデルや性質を更新・再実行し、失敗が検証の陳腐化か実バグかを切り分けます。 |
| `/skill:statechart` | TLA+ モデルまたは Lean 4 証明を検査し Mermaid 図にします。TLA+ は TLC で規則を検査し違反状態への最短経路を示し、Lean 4 は補題の依存関係と証明木を描いて未証明の穴・失敗ステップ・ネイティブ計算・独自公理を指摘します（TLA+ は初回に TLC と Java を導入、Lean は v4.34.1 が必要）。 |
| `/skill:show-me-your-work` | 長時間または無人実行の意思決定ログを TSV（実施内容・理由・証拠・結果）で残します。 |
| `/skill:typescript-best-practices` | TypeScript の設計・実装規約。Cursor では .ts/.tsx 編集時に自動読み込み、OMP では明示指定して使います。 |
| `/skill:make-bot-ui` | Webhook 経由で Grok Bot を起動するカスタム UI（ページ・ダッシュボード・ボタン）を構築し、シークレット設定と Tailscale 公開まで組み上げます。 |

### 文章とコミュニケーション

| コマンド | 概要 |
|---|---|
| `/skill:unslop` | 文章から AI っぽい言い回しや冗長表現を取り除きます。 |
| `/skill:technical-writing` | Diátaxis 構成・Google Developer Docs スタイル・STE・Global English に基づく技術文書規約。ドキュメント・RFC・README・PR 説明文向け。 |
| `/skill:bro` | 直前のメッセージを専門用語なしの平易な言葉に書き直します。 |
| `/skill:ketchup` | 前回の自分の発言以降にセッション内で起きたことを短い平文と図で要約し、判断が必要な点だけ最小限の背景付きで提示します。 |
| `/skill:ketchup-video` | /ketchup と同じく進捗をまとめつつ、字幕付きスライド動画として出力し、判断待ち項目を下に並べます。 |
| `/skill:no-comments` | Comment Sicko にコメントを監査させ、妥当な指摘を修正し、コメントで語られた制約のうちコード検査に落とせるものを提案します。 |

### 振り返りと継続改善

| コマンド | 概要 |
|---|---|
| `/skill:reflect` | セッション終了後の振り返り：ログを読み返し、半年後も有効な教訓だけを抽出して使用スキルへの具体的な改定案を提案し、承認後に反映します。 |
| `/skill:correct` | リポジトリで繰り返すミスを構造的に再発防止します（優先順：アーキテクチャ → 型 → 修正指針付き lint → テスト → ドキュメント）。実際の過去ミスで検知を実証します。 |
| `/skill:no-prose` | エージェント向けの散文（AGENTS.md・ルール・スキル・設計文書）を監査し、強制できる規則はコード・型・lint・テストに置き換えて削除、残りは 3 群の盲検アブレーションで事前登録した基準に届かない文を削除します。 |
| `/skill:automate-me` | 自分の作業スタイルを個人用の -mode スキルとして作成・更新します。 |

### 原則（poteto-mode で自動適用、個別指定も可）

| コマンド | 概要 |
|---|---|
| `/skill:principle-attack-the-premise` | 同じ前提に基づく修正が同じゲートで 2 回以上失敗したときに適用：前提を書き出して直接検証してから次の修正を書きます。 |
| `/skill:principle-boundary-discipline` | バリデーション・エラー処理・アダプタ実装時に適用：防御はシステム境界に集約し、内部は型を信頼して純粋ロジックに保ちます。 |
| `/skill:principle-build-the-lever` | 規模のある作業に適用：手作業せず、実行または検証を担うツール（codemod・スクリプト・生成器）を作り、レビュアーが再実行できる成果物にします。 |
| `/skill:principle-encode-lessons-in-structure` | 同じ注意書きを 2 回目書こうとしたときに適用：文章を増やすのではなく lint・メタデータ・実行時チェック・スクリプトに落とし込みます。 |
| `/skill:principle-exhaust-the-design-space` | 前例のない新規インタラクションや設計判断に適用：決める前に競合する 2〜3 個のプロトタイプを作って並べて比較します。 |
| `/skill:principle-experience-first` | プロダクト・UX・スコープのトレードオフに適用：実装の都合よりユーザーの心地よさを優先します。 |
| `/skill:principle-explain-the-number` | 計測値（高速化・退行・スループット・レイテンシ・評価スコア）を報告・活用する前に適用：律速要因を突き止め、別のものを測っていないか確認します。 |
| `/skill:principle-fix-root-causes` | デバッグ時に適用：症状を最初に壊れた地点まで遡って直します。ガード処理は対象状態が正当な場合のみ修正とみなします。 |
| `/skill:principle-foundational-thinking` | ロジックを書く前に適用：中核の型とデータ構造、土台と機能の順序、並行処理で共有する状態を先に定めます。 |
| `/skill:principle-guard-the-context-window` | コンテキストが膨らみそうなときに適用：大きな出力・長文ファイル・並列探索はサブエージェントへ逃がし、主スレッドには要約だけを残します。 |
| `/skill:principle-laziness-protocol` | リファクタリングや diff 見積もり時に適用：不要な抽象化や層を避け、削除寄りの最小変更を選びます。 |
| `/skill:principle-make-operations-idempotent` | クラッシュやリトライが起き得るコマンド・処理ループ設計時に適用：途中停止しても何度再実行しても同じ最終状態へ収束させます。 |
| `/skill:principle-migrate-callers-then-delete-legacy-apis` | 新しい内部 API を導入するときに適用：同じ波で全呼び出し元を移行し、旧 API を互換層ごと削除します。 |
| `/skill:principle-minimize-reader-load` | 追いづらいコードのレビュー・整理時に適用：階層と隠れた状態を数え、呼び出し元が 1 箇所だけのラッパーを畳んで可変スコープを狭めます。 |
| `/skill:principle-model-the-domain` | 状態遷移や分岐が散らばるロジックで適用：散発的なフラグや条件分岐の代わりに、状態機械や型付きドメインモデルで構造を表現します。 |
| `/skill:principle-never-block-on-the-human` | 元に戻せる作業で「進めてよいか」と聞きたくなったときに適用：先に進めて結果と理由を出し、必要なら修正してもらいます（不可逆操作は必ず確認）。 |
| `/skill:principle-outcome-oriented-execution` | 段階的な書き換え・移行で適用：使い捨ての暫定互換状態を残さず、目標アーキテクチャへ真っ直ぐ収束させます。 |
| `/skill:principle-prove-it-works` | 完了宣言の前に適用：コンパイル成功や推測ではなく、実際の成果物を動かして検証します。 |
| `/skill:principle-redesign-from-first-principles` | 新要件を既存設計へ組み込むときに適用：継ぎ接ぎせず、最初からその要件があった前提で設計し直します。 |
| `/skill:principle-separate-before-serializing-shared-state` | 複数の並行処理が同じファイル・ブランチ・状態を書き得る場合に適用：まず共有自体を解消し、不可避な単一書き込みだけ構造的に直列化します。 |
| `/skill:principle-sequence-verifiable-units` | 複数ステップの変更や積み上げ PR に適用：各ステップが検証で完結する小単位に分け、順序そのものが正しさの証明になるよう積み上げます。 |
| `/skill:principle-subtract-before-you-add` | 追加・リファクタ・書き換えの順序決めに適用：先に死んだコードや不要チェックを削り、単純な土台の上に足します。 |
| `/skill:principle-test-behavior-not-implementation` | テストの作成・修正時に適用：内部実装ではなく外部から観測できる振る舞いを検証し、リファクタで壊れないテストにします。 |
| `/skill:principle-type-system-discipline` | 静的型言語での型・シグネチャ設計時に適用：不正な状態を型で表現不能にし、境界で外部データをパースして網羅性チェックを効かせます。 |

## サブエージェントロール

アップストリームの pstack は `Task` 呼び出しごとにモデルを指定しますが、OMP はデフォルトでエージェント名にモデルを紐づけます（`task.perCallModel` オフ）。そのためアダプタの Models 表の各行を独立した OMP エージェントに展開しています。各ロールはアップストリームの起動形態に応じて `poteto-agent`・`poteto-task`・`poteto-readonly`・`comment-sicko` の定義を引き継ぎ、`poteto-independent-reviewer` のみ独自の完全レビュー定義を持ちます。

`/skill:setup-pstack` を使うと `omp models` に合わせて全 18 ロールを一括設定でき、`/agents` からいつでも個別変更できます（保存先は `~/.omp/agent/config.yml` の `task.agentModelOverrides`）。モデル未設定の補助エージェントは呼び出し元セッションのモデルを引き継ぎます。

| エージェント | 概要 |
|---|---|
| `poteto-agent` | アップストリームの poteto-agent：特定ロールに当てはまらないタスク用の汎用実装エージェント。着手前に poteto-mode を読み込みます。 |
| `poteto-task` | アップストリームのロール未指定汎用ワーカー（generalPurpose）。ファイルの読み書きが可能です。 |
| `poteto-readonly` | アップストリームのロール未指定読み取り専用ワーカー（generalPurpose + readonly）。比較・照合・事実確認などの軽い調査向け。diff 全体の独立レビューには poteto-independent-reviewer を使います。 |
| `poteto-feature` | アップストリームの「feature, refactoring」ロール：Feature / Refactoring プレイブックに従って機能開発・挙動変更・リファクタリングを行います。 |
| `poteto-bug-fix` | アップストリームの「bug-fix」ロール：Bug fix プレイブックに従って再現・原因特定・修正を行います。 |
| `poteto-perf-issue` | アップストリームの「perf-issue」ロール：Perf issue プレイブックに従って計測・ボトルネック特定・高速化を行います。 |
| `poteto-hillclimb` | アップストリームの「hillclimb」ロール：評価指標に対して反復改善し、最も良い検証済み結果を残します。 |
| `poteto-judgment` | アップストリームの「judgment and prose」ロール：設計判断・ドキュメント・提案書・PR 説明文の作成を担当します。 |
| `poteto-explorer` | OMP 独自の読み取り専用コード探索席：手動の /skill:how、/skill:pstack-teach（内部で how を実行）、および poteto-grill の下調べ用（poteto-mode は 0.15.41 から how を自動呼び出しせず、why もサブエージェントを起動しません）。poteto-readonly や poteto-independent-reviewer とは別にモデルを設定できます。 |
| `poteto-runner-claude` | アップストリームの「arena runners」Claude 席：/arena で他モデルと独立に候補実装を作成します。 |
| `poteto-runner-gpt` | アップストリームの「arena runners」GPT 席：/arena で他モデルと独立に候補実装を作成します。 |
| `poteto-runner-gemini` | アップストリームの「arena runners」Gemini 席：/arena で他モデルと独立に候補実装を作成します。 |
| `poteto-reviewer-claude` | アップストリームの「interrogate reviewers, arena cross-judge pool」Claude 席：/interrogate での敵対的レビューおよび /arena の他社モデル判定を担当。読み取り専用。 |
| `poteto-reviewer-gpt` | アップストリームの「interrogate reviewers, arena cross-judge pool」GPT 席：/interrogate での敵対的レビューおよび /arena の他社モデル判定を担当。読み取り専用。 |
| `poteto-reviewer-gemini` | アップストリームの「interrogate reviewers, arena cross-judge pool」Gemini 席：/interrogate での敵対的レビューおよび /arena の他社モデル判定を担当。読み取り専用。 |
| `poteto-swarm-worker` | アップストリームの「swarm workers」ロール：/swarm の並列ワーカー、および /poteto-mode の検証実行に使用します。 |
| `comment-sicko` | アップストリームの Comment Sicko：/no-comments で起動されるコメント監査役。冗長なコメントや回りくどいコードを指摘します。 |
| `poteto-escalation` | pstack の失敗ベースのエスカレーション第 1 席：担当ロールが同じ検証に 2 回続けて失敗し、前提を確認したあとに引き継ぎます。コード編集可。 |
| `poteto-fable` | アップストリームの「Fable 5.2 例外」エスカレーション席：poteto-escalation でも 2 回連続失敗した場合、またはユーザーが Fable を明示指定した場合に引き継ぎます。コード編集可。 |
| `poteto-grill-critic` | OMP 独自の poteto-grill 批評席：ブリーフ提示前にユーザーの元の発言と照合し、要件漏れ・意図のズレ・矛盾をチェックします。読み取り専用。 |
| `poteto-independent-reviewer` | Cursor の Bugbot の代わりとなる OMP 独自の非同期独立レビュー席：バックグラウンドで独立して精査し、強結合でない todo の進行を止めません（並行作業が混ざらないよう明示コミット範囲で審査）。強結合な後続工程やマージ・PR・完了直前のみ待機し、構造化レポート（P0〜P3）で実害が見つかれば新規修正タスクを再投入します。読み取り専用。 |

## 同梱拡張スキル（任意）：poteto-grill

本リポジトリ同梱の独自スキルで、アップストリームの pstack には含まれません（ソース：`pstack/omp/skills/poteto-grill/`）。純粋なアップストリーム版だけ使いたい場合は `skills.ignoredSkills` に入れるか、手動で呼ばなければ動作しません。

pstack のワークフローは丁寧なぶん長丁場になります。アイデアが曖昧なまま走り出すと AI が勝手に補完して脱線しがちです。`poteto-grill` は着手前に会話形式で要件を詰め、Lauren のスキル要件に沿った `/poteto-mode` 実行用ブリーフに仕上げます。

1. 作業の最初でも途中でも `/skill:poteto-grill <アイデア>` で開始できます。

2. 5 モジュール（目標・完了条件・証拠・手がかり・制約）を順に固めます。先の話題で出た情報は先に控え、後ろの変更で前が変われば巻き戻して同期します。会話や設計調査で既に確定しているモジュールや実質的な分岐がないモジュールは形式的な確認を挟まずそのまま進みます。

3. 目標がまだぼんやりしている間は、観点を広げたり簡単な調査・試作を行ってから 1 つの明確な目標へ収束させます。

4. 質問で止まるターンは 3 段構成（現在のモジュール・理解と見解・真の分岐があるときだけの質問）です。質問は 1 回最大 5 問、推奨案付きで、A と B で本当に別の成果物になる選択だけを尋ねます。

5. 確認を頼まれた事項はコードや実データで裏取りしてから答えます。場当たり的なパッチが矛盾を生むと分かったら、そのまま指摘してアーキテクチャ設計を挟むよう提案します。

6. 会話で既に示された証拠や手がかりはそのまま取り込みます。検証形式が未指定ならタスクに合う 2〜4 案を推奨付きで提示します。完了条件には 1 件ずつ見せる証拠を付け、今回は確かめられないものはそう明記します。手がかりはユーザーが伝えた事実と依頼された調査結果だけを残します（なければ「なし」）。

7. 「何を作るか（成果・完了基準・見せる証拠・絶対に触らない線）」はユーザーが決め、「どう実装するか」は `/poteto-mode` に任せます。技術的な質問をユーザーに投げることも、ブリーフの中で先に決めてしまうこともしません。得られる成果が変わる場合だけ調べ、結果を平易な言葉で伝えます。会話では平易な言葉とインライン SVG / Mermaid を使います。

8. アーキテクチャ設計とマルチモデル検討はユーザーから依頼されたときだけ実行します：
   - アーキテクチャ設計はアップストリームの `architect`（大規模・論争時は `arena`）を使います。`poteto-grill` 内で複数候補を出した場合は、別裁判役を指定しない限りメインセッションが直接採点・統合します。
   - マルチモデルは「一緒に考える」（3 社の読み取り専用席 `poteto-reviewer-claude` / `poteto-reviewer-gpt` / `poteto-reviewer-gemini` が独立回答し並べて表示）と「レビューする」（コード・データ・発言を根拠に問題点を挙げ、承認前に本文を書き換えない）に対応します。

9. 5 モジュールが揃ったら、`/poteto-mode` への最初の指示となるブリーフを、ユーザー自身の言葉による平易な文章で書きます。完了条件のすぐ下に、それぞれ見せる証拠を並べます。パスやバージョン番号などの正確な出どころは末尾の手がかり詳細にだけ置き、要件としては扱いません。ブリーフはセッション領域の `local://<名前>.md` に保存して絶対パスを返し、リポジトリ内に一時 spec や ADR を散らかしません。

10. 提示前にユーザー発言の原文を保存し、固定の読み取り専用批評席 `poteto-grill-critic` で要件漏れ・意図のズレ・内部矛盾・ユーザーが読めない技術的な記述をチェックします。確認のときはブリーフ本文をそのまま見せ、最終確認と起動確認は 1 行にまとめています。OK を返せばそのまま `spec-to-poteto` で独立 worktree タブを起動します（現ウィンドウ実行や PR/MR 作成の指定も可）。

11. 将来アップストリームに同名の `poteto-grill` が追加された場合、生成スクリプトは上書きせずエラーで停止します。

## 同梱拡張スキル（任意）：spec-to-poteto

本リポジトリ同梱の独自スキルで、アップストリームの pstack には含まれません（ソース：`pstack/omp/skills/spec-to-poteto/`、Tern ターミナル必須）。確定ブリーフを専用の git worktree（`worktrees/<名前>`）と新しい Tern タブの `/poteto-mode` に投入し、ゼロトークン監視スクリプトで自動起床・検証・再開まで回します。ベースブランチへのマージは、あなたが「可以合并」と言うまで行いません。CLI 完結のため外部ボットからのリモート起動・監視にも向いています。

| コマンド | 動作 |
|---|---|
| `/skill:spec-to-poteto <確定ブリーフの絶対パス> [補足]` | worktree 作成、ローカルルール同期、Tern タブで `/poteto-mode` 起動、ゼロトークン監視を接続 |
| `/skill:spec-to-poteto 核验 [名前]` | 完了・コミット・証拠を確認して報告し、マージせずに止まる |
| `/skill:spec-to-poteto 回收 [名前]`（または `可以合并`） | あなたが言ったときだけ：記録済みベースブランチへマージ、監視停止、タブ終了、worktree 削除 |
| `/skill:spec-to-poteto 重开 [名前]` | 同じタブで OMP を終了し `--resume` で同一セッションを再開（拡張再読込や UI 復旧用） |

検証・回収・再開で `[名前]` を省略すると、稼働中の worktree 一覧（ブランチ・状態・先行コミット数）を表示して選べます。

1. **起動：** ブリーフ名からタスク名を決め、`/worktrees/` の gitignore を確認し、ベースブランチ（`branch.<name>.poteto-base`）を記録してローカル除外／`skip-worktree` ルールを同期します。現在ウィンドウと同じプロファイル起動コマンドで Tern タブを開いて `/poteto-mode` を送り（`~/.omp/agent/exec-window.yml` があれば `--config` で重ね、実行ウィンドウだけに効かせたい設定をここに置けます）、デタッチされたゼロトークン監視（`<git-common-dir>/poteto-watch/<name>.{pid,log}`）を付けます。作業完了時は監視がメインペインを起こして検証させ、質問待ちや終了時はメインペインを起こしてあなたに伝えます。既定はローカルコミット止め（PR/MR は明示指定時のみ）、スクショや録画はブリーフ隣の `<名前>-artifacts/` に保存します。`--no-watch` で監視を無効化できます。

2. **検証：** タブがアイドル状態であること、全完了条件と証拠が揃っていること、変更がコミット済みで巨大ファイル混入がないことを確認し、コミット・差分の規模・証拠を報告して止まります。マージもタブ終了もせず、あなたの「可以合并」を待ちます。

3. **回収**（あなたの「回收」か「可以合并」のときだけ）：アイドルと完了を再確認し、同期したルールファイルを外し、worktree 内に残った成果物を `<名前>-artifacts/` へ退避したのち、記録済みベースブランチとリポジトリ規約に従ってマージし、監視停止・タブ終了・worktree 削除を完了します。ウィンドウ内のサブエージェントがウィンドウ自身のブランチへ戻すマージはこの対象外です。

4. **再開：** アイドル確認後に旧監視を止め、`/exit` を送って同一プロファイル起動コマンドと `--resume` で復帰し、監視を再接続します。

5. 将来アップストリームに同名の `spec-to-poteto` が追加された場合、生成スクリプトは上書きせずエラーで停止します。

## 更新とメンテナ向け自動同期（任意・macOS）

独立公開リポジトリ `pstack-omp` を利用している場合は、`git pull` だけで検証済みのアップストリーム更新と OMP アダプタ更新をまとめて取得できます。`cursor/plugins` を直接追従するメンテナは、macOS の launchd で `pstack/omp/bin/watch-upstream`（独立 worktree で Tern + OMP `poteto-mode` を起動し `finalize-pstack-sync` / `publish-standalone` まで自動化）または軽量日次スクリプト `pstack/omp/bin/update-pstack` を実行できます（ログ出力先は `~/.omp/agent/logs/` 推奨）：

1. アップストリーム取得後、一時 worktree でマージ・再生成・OMP 実起動チェック（stderr を監視し拡張ロード失敗も不合格扱い）を行います。すべて通った場合のみ常用ディレクトリを fast-forward し、失敗時は常用ディレクトリに触れず macOS 通知を出します。

2. `skills.includeSkills` が空なら全スキルが自動で有効になります。ホワイトリスト運用時は新規アップストリームスキルを自動追記します（中国語サマリー未作成のスキルは英語のままにし、通知で一覧表示）。

3. `default` と `~/.omp/profiles/` 配下で `extensions` が本リポジトリを指す全プロファイルを走査し、未設定ロールやアップストリームの新設・退役ロール線を通知します（書き換えるのは `default` のホワイトリストのみ）。

4. 対象はスクリプト自身の配置リポジトリ（`realpath` で解決するためシンボリックリンク経由でも実体を指します）。`PSTACK_REPO` で上書き可能。内部の `omp` 呼び出しはすべて `--profile=default` を明示し、別プロファイルからの手動実行でも誤変更しません。

5. `pstack-check load` は既定で本リポジトリを指す全プロファイルを検証します（`--profile <名前>` や `PSTACK_PROFILES=a,b` で絞り込み可）。該当プロファイルが 0 件なら未検証として非ゼロ終了します。

6. 常用ディレクトリに未コミットのローカル変更がある場合、更新前に `pstack/omp/bin/adopt-local-edits` がソースファイル（`pstack/omp/`・`pstack/docs/harness/omp.md`・`harness/pstack-omp/` のみ）を自動コミットし、再生成と content 検証を通します。アップストリームファイルに変更がある場合は当日の更新をスキップし、対象ファイル一覧を通知します。
