# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # 開発サーバー起動（astro dev）
npm run build      # 静的サイトビルド（astro build）
npm run preview    # ビルド結果を workerd 上でプレビュー（astro preview）
npm run deploy     # ビルド＋Cloudflare Workers デプロイ（cf deploy --prebuilt）
npm run typecheck  # cf workers types + astro sync + tsc（.astro は content mapper で検査。ADR 0008）
npm test           # Vitest（ビルド成果物 .cloudflare/output/ を読むテストがあるため build 後に実行する）
npm run test:watch # Vitest ウォッチ実行
```

lint コマンドは未設定。CI（`.github/workflows/ci.yml`）は push（main）と全 PR で
typecheck → build → test を実行する。方針は ADR 0005 参照。

## ドキュメント方針

**過去の経緯・意思決定の過程は ADR（`docs/adr/NNNN-*.md`）にのみ記述する。README やコードコメントには書かない。**

- README・コードコメントは「現在どうなっているか / どう使うか」だけを現在形で書く。
  「当初は〜だったが〜に変更した」「A と B を比較して C を選んだ」といった経緯・理由は書かない。
- 設計判断の背景・検討した代替案・却下理由・トレードオフは ADR に集約する。
  必要なら README/コメントから該当 ADR へリンクする（説明の再掲はしない）。
- ADR は連番（`0001` から）＋ Nygard 形式（ステータス / コンテキスト / 決定 / 影響）。
  過去の決定を覆す場合は当該 ADR を `Superseded` にして後続 ADR を追加する（既存 ADR は書き換えない）。

## 日時の扱い

**開発・運用で日時を扱うときは日本時間（JST, UTC+9）をデフォルトとする。** 経緯は ADR 0004 参照。

- 開発・ビルド（`npm run dev` / `npm run build` / `npm run deploy`）は `TZ=Asia/Tokyo` を設定済み。
- Cloudflare Workers ランタイム（SSR: `/api/hit`, `/admin/analytics`）は常に UTC で動作し `TZ` の
  影響を受けない。D1 に保存する `ts` は UTC unix epoch 秒のまま保持し、JST への変換は
  読み出し・集計クエリ側で行う（例: `date(ts, 'unixepoch', '+9 hours')`）。
- `/admin/analytics` の日別集計・表示は日本時間で行う。24 時間 / 7 日 / 30 日の相対集計は
  タイムゾーンに依存しないため UTC 基準の計算のままでよい。
- 新しく日時を扱うコードを書く場合もこの原則（保存は UTC、表示・集計は JST 変換）に従う。

## 開発ワークフロー

### プッシュ前のコードレビュー（必須）

**`git push` する前に、必ずサブエージェント（Task/Agent tool）でコードレビューを実施する。**

- 変更を commit したら、push の前に Agent tool でサブエージェントを起動し、その差分（`git diff`）をレビューさせる
- レビュー観点：バグ・不具合、可読性、このリポジトリの規約（上記 Architecture のルール、とくにコンテンツ配置と画像管理）への準拠
- サブエージェントが指摘した問題は、push 前に修正する（対応不要と判断した場合はその理由を明示する）
- レビューと必要な修正が完了してから、はじめて `git push` する

## Architecture

**Cube Voyage** — スピードキューブ（ルービックキューブ）情報サイト。Astro 7 + Cloudflare Workers で構成。

### コンテンツ配置（最重要）

すべての本文は `src/content/**/*.md` に置く（Astro Content Collections）。ファイルのパス階層がそのまま URL になる。

```
src/content/how-to-solve.md            → /how-to-solve/
src/content/how-to-solve/beginner.md   → /how-to-solve/beginner/
```

フロントマター必須フィールド：
```yaml
---
title: "ページタイトル"
order: 2        # 兄弟ページ間のソート順（昇順）
---
```

### ナビゲーション生成（`src/lib/nav.ts` / `src/lib/nav-core.ts`）

ナビゲーション・パンくず・子ページ一覧は **frontmatter + ファイルパスからビルド時に自動導出**する。ナビ構成を変えたい場合はフロントマターの `order` を変えるか、ファイルを移動する。

導出ロジックは `src/lib/nav-core.ts`（Astro 非依存の純粋関数）にあり、`src/lib/nav.ts` は
`astro:content` からページ一覧を取得して `buildNav()` に渡すだけの層。ロジックを変更するときは
`nav-core.ts` を編集し、`tests/nav-core.test.ts` を更新する。

- `primaryNav` — ヘッダー主要ナビ。`src/lib/site.ts` の `PRIMARY_SLUGS` で順序を制御
- `footerNav` — PRIMARY_SLUGS 以外のトップレベルページ
- `getChildren(path)` — 指定パスの直下子ページ一覧（order → path 昇順）
- `getBreadcrumb(path)` — パンくずリスト（現在ページを除く祖先）

### ページルーティング

- `src/pages/[...slug].astro` — Content Collection の全エントリーを `DocPage` レイアウトで描画
- `src/pages/index.astro` — トップページ（`src/home.md` の本文を埋め込む）
- `src/pages/teapot.astro` — Easter egg。`export const prerender = false` で SSR にし HTTP 418 を返す
- `src/pages/404.astro` — 404 ページ

### レイアウト

- `BaseLayout.astro` — `<html>`・`<head>`・SEO・OGP。全レイアウトの基底
- `DocPage.astro` — Content Collection ページ向け。パンくずを自動付与

### デプロイ構成

- ほぼ全ページ SSG（`output: 'static'`）
- teapot ルートのみ SSR（Cloudflare Workers 上でオンデマンドレンダリング）
- Worker の名前・互換性設定・バインディング（D1 `ANALYTICS_DB`、secret `ANALYTICS_DASH_KEY`）は `cloudflare.config.ts` に定義する（`wrangler.toml` は使わない。経緯は ADR 0007）
- ビルド出力は `.cloudflare/output/v1/`（Build Output Specification）。静的ファイルは `workers/default/assets/`、Worker は `workers/default/bundle/`
- Cloudflare Workers の静的アセット配信はアセット未一致時に自動で Worker へフォールバックするため、`/teapot` のような非静的ルートは追加設定なしで Worker 側にルーティングされる（Pages ではなく Workers 用の構成）
- `trailingSlash: 'always'` — 末尾スラッシュを必須にする

### 画像

**記事内で使用する画像はすべて `src/assets/` で管理する（`public/` には置かない）。**

- 配置先：`src/assets/YYYY/MM/ファイル名`（例：`src/assets/2024/03/cube.jpg`）
- Markdown からは相対パスで参照する
- Astro の画像最適化（`imageService: 'compile'`）を有効化済み。Sharp でビルド時に変換される
- カバー画像（`coverImage` frontmatter）は `<Image>` コンポーネント（`astro:assets`）で描画する
- Markdown インライン画像（`![]()` 構文）もビルド時に最適化される。GIF はアニメーションを保持したまま通過する
- Markdown では `@assets/` の画像を表示（`![]()`）するだけにし、リンク先（`[...](@assets/...)`）には使わない。
  Astro はリンクの `href` を解決しないため、リンク切れになる（ADR 0009）
- 画像を拡大表示用にリンクしない。細部を見せたい図は、原本をそのまま本文に表示する。`image.layout: 'constrained'` により
  本文幅に収まるよう表示され、端末に合った幅の候補（srcset）がビルド時に生成されるため、原本を縮小して置く必要はない

### 配布ファイル

壁紙・PDF などダウンロードさせるファイルは `public/downloads/YYYY/MM/ファイル名` に置き、
`[...](/downloads/YYYY/MM/ファイル名)` の絶対パスでリンクする（記事内で表示する画像ではないため `src/assets/` の対象外）。
