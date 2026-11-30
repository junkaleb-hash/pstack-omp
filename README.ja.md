<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pstack/omp/assets/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="pstack/omp/assets/hero-light.svg">
  <img alt="pstack for OMP — Lauren Tan の pstack ワークフローを oh-my-pi 上でネイティブ動作" src="pstack/omp/assets/hero-light.svg" width="100%">
</picture>

<br>

[English](README.md) · **日本語** · [中文](README.zh-CN.md)

[![OMP 19.2.1+](https://img.shields.io/badge/OMP-19.2.1%2B-18181B?style=flat-square&labelColor=27272A)](https://github.com/can1357/oh-my-pi)
[![Upstream pstack](https://img.shields.io/badge/upstream-cursor%2Fplugins-B45309?style=flat-square&labelColor=27272A)](https://github.com/cursor/plugins/tree/main/pstack)
[![Upstream Edits](https://img.shields.io/badge/upstream_edits-0_bytes-059669?style=flat-square&labelColor=27272A)](pstack/LICENSE)
[![License: MIT](https://img.shields.io/badge/license-MIT-9E2A42?style=flat-square&labelColor=27272A)](LICENSE)

[インストール](#インストール) · [OMP 移植の仕組み](#omp-移植の仕組み) · [よく使うコマンド](#よく使うコマンド) · [スキル・エージェントハンドブック](harness/pstack-omp/README.ja.md)

</div>

---

Lauren Tan の [**pstack**](https://github.com/cursor/plugins/tree/main/pstack) を [**oh-my-pi**](https://github.com/can1357/oh-my-pi)（OMP）上でそのまま動かせるようにした独立リポジトリです。

`cursor/plugins` から pstack に必要なファイルだけを無関係なプラグイン抜きで 1 バイトも変えずに同期し、OMP アダプタ層と生成済みの `harness/pstack-omp/` 実行ツリーを同梱しています。アップストリームの更新は毎回ローカルで実際の OMP 検証を通してから `main` に公開されるため、pstack のプレイブック・原則・スキルが一式そのまま動きます。

> [!TIP]
> **OMP で動かすとむしろ強い理由は？** 一番大きいのは **モデル選択の自由度** です。Cursor の標準カタログでは最新の GPT-6 / Codex 系が使えません（旧世代の GPT-5.6 も暫定延長のみで、枠外の API 従量課金かつ ChatGPT サブスク連携不可）。一方 OMP なら、Claude・GPT-6 / Codex・Gemini・DeepSeek など自分が契約しているプロバイダやサブスクを自由に組み合わせて、pstack の各ロールに一番相性のいいモデルを割り当てられます。

## 実運用での数字

2026 年 10 月から毎日の主力環境として稼働中：

| `/poteto-mode` セッション | サブエージェント実行 | アップストリーム同期 | 総コミット *(導入前後 55 日)* |
| :---: | :---: | :---: | :---: |
| **296 回** | **6,478 回** | **19 回同期 · 破損 0 回** | **5,796 → 7,015** *(マージ 249 → 1,080)* |

## インストール

前提：**OMP 19.2.1 以上**、**Bun**、**git**。*（自動同期スクリプトはメンテナ向けの macOS launchd、`spec-to-poteto` は Tern が必要ですが、それ以外は不要です。）*

| パターン | 内容 | 追加要件 |
| :--- | :--- | :--- |
| **パターン A · 純粋な pstack** | アップストリーム pstack の OMP 移植のみ（自作拡張なし） | なし |
| **パターン B · フル構成** | 純粋な pstack + `poteto-grill` + `spec-to-poteto` + 任意 [`jev-omp`](https://github.com/junkaleb-hash/jev-omp) | Tern *（`spec-to-poteto` 使用時のみ）* |

### パターン A：純粋な pstack だけ使う（自作ツールなし）

1. **リポジトリをクローン：**

   ```sh
   git clone https://github.com/junkaleb-hash/pstack-omp.git
   ```

2. **`~/.omp/agent/config.yml` に生成ディレクトリを登録** *（自作スキル 2 つを一覧から隠したい場合は `ignoredSkills` に追加してください。どちらも手動起動専用なので呼ばなければ動くことはありません）*：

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

3. **ロールごとのモデル設定：** OMP を再起動し、`/skill:setup-pstack` を実行します。`omp models` から利用可能なモデルを自動検出し、全 18 ロールのモデル設定を順番に完了できます *（`/agents` からいつでも個別調整可能）*。

4. **ロードと疎通を検証：**

   ```sh
   pstack/omp/bin/pstack-check load
   ```

5. **アップデート：** `pstack-omp` 内で `git pull` を実行するだけで、検証済みのアップストリーム更新と OMP アダプタ更新をまとめて取得できます。

### パターン B：フル構成（普段使いの 3 ツール込み）

パターン A から `ignoredSkills` を外すと、実運用の課題から作った 3 つの補助ツールが使えます：

1. **`poteto-grill` — 長丁場の実行前に仕様を固めてハルシネーションを防ぐ**<br>
   pstack のフローは丁寧なぶん長くなります。要件が曖昧なまま走り出すと AI が勝手に補完して脱線しやすく、特に非エンジニアほどハマりがちです。`/skill:poteto-grill <アイデア>` は対話で要件を整理して Lauren のワークフローに沿うブリーフに整えてから `/poteto-mode` へ渡し、提出前には固定の読み取り専用批評席（`poteto-grill-critic`）があなたの原文と突き合わせて漏れや勝手な脚色を防ぎます。

2. **`spec-to-poteto` — worktree 作成・監視・検証を自動化、マージと後片付けはあなたの確認後（外部ボット連携にも対応）**<br>
   確定ブリーフを独立 git worktree と Tern タブの `/poteto-mode` に投げ、ゼロトークンのバックグラウンド監視スクリプトで完了や質問待ちを検知してメインペインを起こします。実行が完了しても、メインペインは結果を検証して報告するだけです。マージ、タブの終了、worktree の削除は、あなたが `回收` か `可以合并` と入力してから行います。すべて CLI 駆動のため、外部ボットからのリモート起動・監視も簡単です。

3. **`jev-omp` — タスク別モデル自動ルーティング＋サブスク残枠バランス（独立プラグイン）**<br>
   pstack に縛られない独立 OMP プラグイン（[**junkaleb-hash/jev-omp**](https://github.com/junkaleb-hash/jev-omp)）。サブエージェント起動時に TypeSafe の分類モデル Jev がタスク内容を読み、フロントエンド／バックエンド／画像確認／軽量テキストなどのプールから最適なモデルを自動選択しつつ、複数サブスクの残枠をバランスよく消費します。
   - **実測値：** 本番稼働の最初の 2 日間で **149 回**の起動を **3 プロバイダ・11 モデル**へ自動振り分け。分類エラー **0 回**、追加レイテンシ中央値 **918 ms**、1 回あたりの分類コストは約 **$0.00008**（計約 $0.012）。

## OMP 移植の仕組み

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pstack/omp/assets/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="pstack/omp/assets/architecture-light.svg">
  <img alt="pstack-omp アーキテクチャ：cursor/plugins アップストリーム → OMP アダプタ層 → harness/pstack-omp 実行ツリー" src="pstack/omp/assets/architecture-light.svg" width="100%">
</picture>

</div>

Cursor の `Task` は呼び出しごとにモデルを指定できますが、OMP はデフォルトでエージェント定義ごとにモデルを紐づけます（`task.perCallModel` オフ）。この差を吸収するために以下を用意しています：

- **ロールごとにエージェントを分離：** pstack のモデル表にある各ロールを個別の OMP エージェント化（`poteto-feature`、`poteto-bug-fix`、`poteto-judgment`、Lauren 原版の失敗時エスカレーション席 `poteto-escalation` / `poteto-fable`、arena 各席、Cursor の Bugbot の代わりに非同期バックグラウンド審査を行う `poteto-independent-reviewer` など補助含め計 **21 体**）。
- **アップストリーム無改変のアダプタ方式：** [`pstack/docs/harness/omp.md`](pstack/docs/harness/omp.md) に Cursor と OMP の全対応表をまとめ、`poteto-mode` 拡張がシステムプロンプトへ自動注入します。
- **生成ツリー方式：** [`bin/generate-omp-tree.mjs`](pstack/omp/bin/generate-omp-tree.mjs) がアップストリームの生成スクリプトをそのまま活かして `harness/pstack-omp/` を出力します。Matt Pocock の同名スキルと衝突しないよう、`tdd` と `teach` は `pstack-tdd` / `pstack-teach` にリネームしています。
- **安全ゲートと操作性：** pstack セッション中のみ、`main`/`master`/`trunk`/デフォルトブランチへの強制プッシュや削除、`git push --mirror`、`gh repo delete` を実行前に確認ダイアログで止めます。ステータスバー表示、`Option+Shift+O`（Linux/Windows では `Alt+Shift+O`）トグル、`omp --poteto` 起動オプション、実行中のキュー投入にも対応。
- **検証付き自動同期・公開（メンテナ向け任意・macOS）：** `cursor/plugins` を追従するローカル環境では、`pstack/omp/bin/watch-upstream` が更新を検知して独立 worktree で Tern + OMP（`poteto-mode`）を自動起動し、`finalize-pstack-sync` と `publish-standalone` 経由で検証・公開します（軽量な日次スクリプト `pstack/omp/bin/update-pstack` も同梱）。一般ユーザーは `git pull` のみで最新化できます。

## よく使うコマンド

| コマンド / ショートカット | 動作 |
| :--- | :--- |
| `/poteto-mode <タスク>` | モードをオンにして開始（`/poteto-mode off` で終了） |
| `Option+Shift+O` *(Win/Linux：`Alt+Shift+O`)* | ターンを消費せずモード切替（起動時オンは `omp --poteto`） |
| `/skill:setup-pstack` | 利用可能なモデルを検出し全 18 ロールを一括設定 |
| `/skill:poteto-grill <アイデア>` | アイデアを実行ブリーフに整理 |
| `/skill:spec-to-poteto <ブリーフ>` | 独立 worktree と Tern タブで自動実行 |
| `/skill:<スキル名>` | その他すべての pstack スキルを呼び出し（[全一覧](harness/pstack-omp/README.ja.md)） |

## 謝辞

- **[Lauren Tan](https://github.com/poteto)** — pstack に出会う前は、自分でスキルを書いては数日で作り直すループから抜け出せずにいました。pstack のおかげでその沼から完全に卒業できました。プレイブックも原則も完成度が圧倒的に高く、自分で車輪を再発明する必要がありません。彼女のファイルは 1 バイトも変更していません。
- **[Can Bölük](https://github.com/can1357) & Stencil Labs** — OMP はこれまで使った中で一番出来のいいエージェントハーネスで、毎日の開発はすべて OMP 上で回しています。Tern のベータ招待もありがとうございます。Tern のデザインと美学は本当に頭一つ抜けていて、使ったことのあるターミナルの中でダントツで一番好みです。なお OMP は Mario Zechner の [Pi](https://github.com/badlogic/pi-mono) から派生しています。
- **[Matt Pocock](https://github.com/mattpocock)** — pstack に移る前は毎日 [Matt のスキル](https://github.com/mattpocock/skills) にお世話になっていて、公開されている知見から本当に多くを学びました。`poteto-grill` は彼の grilling スキルをベースにしており、今も彼のスキルと pstack を併用しています。

<details>
<summary><strong>メンテナンスと制限事項</strong></summary>

### メンテナンス

手動で編集するのは `pstack/omp/` と `pstack/docs/harness/omp.md` のみです。`harness/pstack-omp/` は自動生成物、それ以外はアップストリーム原本です。

```sh
bun test pstack/omp                          # 拡張・監視・同期スクリプトの単体テスト
node pstack/omp/bin/generate-omp-tree.mjs    # harness/pstack-omp を再生成
pstack/omp/bin/pstack-check load             # 各プロファイルで OMP 実起動チェック
```

`cursor/plugins` に接続したローカル作業ツリーでは、`pstack/omp/bin/pstack-check content` でアップストリーム無改変チェック、`pstack/omp/bin/publish-standalone` で独立公開リポジトリへの出力・プッシュも行えます。

### 制限事項

- メンテナ向けの自動同期スクリプトは macOS（launchd＋通知、`watch-upstream` は Tern も使用）前提です。通常の `git pull` 運用には不要です。
- `spec-to-poteto` には Tern が必要です（他の機能は Tern なしで動作します）。
- OMP のピッカーに表示されるスキル・エージェントの frontmatter 説明文は現在中国語です（`harness/pstack-omp/` のハンドブック自体は英語・日本語・中国語の 3 言語対応で、アップストリームの英語スキル本文も原文のままです）。
- 安全ゲートは定型 CLI コマンドのみを捕捉します。本番デプロイやデータ削除、外部送信などは引き続き pstack 本来のルールに依存します。

</details>

---

**ライセンス：** MIT。アップストリーム pstack の著作権は Lauren Tan（[`pstack/LICENSE`](pstack/LICENSE)）、`deslop` およびアップストリーム生成スクリプトの著作権は Cursor（`cursor-team-kit/LICENSE`）、OMP アダプタ層（`pstack/omp/` および `pstack/docs/harness/omp.md`）の著作権は 2026 Kaleb（[`LICENSE`](LICENSE)）。詳細は `THIRD_PARTY_NOTICES.md` を参照してください。
