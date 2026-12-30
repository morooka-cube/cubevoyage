# Cube Voyage

https://cubevoyage.net

---

## アーキテクチャ

| 項目 | 内容 |
|---|---|
| フレームワーク | Astro 7（`output: 'static'`） |
| アダプタ | `@astrojs/cloudflare` |
| ホスティング | Cloudflare Workers（静的アセット配信 + Worker フォールバック） |
| 本文 | `src/content/**/*.md`（Astro Content Collections） |

```
src/
  assets/YYYY/MM/   ← 記事内で使用する画像（public/ には置かない）
  components/       ← Header / Footer / Breadcrumbs
  content/
    **/*.md         ← 各ページ本文（URL階層 = ディレクトリ構造）
  layouts/
    BaseLayout.astro
    DocPage.astro   ← Content Collection ページの共通レイアウト
  lib/
    site.ts         ← サイト定数（title/description・主要ナビ slug）
    nav.ts          ← Content Collections からページ一覧を取得して nav-core に渡す
    nav-core.ts     ← ナビ/パンくず/子一覧の導出ロジック（Astro 非依存の純粋関数）
    types.ts
  pages/
    [...slug].astro ← Content Collection の全エントリーを描画
    index.astro     ← ホーム（src/home.md の本文を埋め込む）
    404.astro
  home.md
  content.config.ts ← Content Collection スキーマ定義
  styles/global.css
public/
  robots.txt
  downloads/YYYY/MM/ ← 配布ファイル（壁紙・PDF）。/downloads/... でリンクする
tests/
  nav-core.test.ts     ← ナビ導出ロジックの単体テスト
  build-output.test.ts ← ビルド成果物を検証するスモークテスト
```

---

## セットアップ

```bash
npm install
```

## 開発・ビルド

```bash
npm run dev       # 開発サーバー（http://localhost:4321）
npm run build     # .cloudflare/output/ に出力
npm run preview   # astro preview（ビルド結果を workerd 上でプレビュー）
npm run deploy    # ビルド＋Cloudflare Workers デプロイ
```

## テスト・型チェック

```bash
npm run typecheck            # cf workers types + astro sync + tsc（.astro も検査。型エラーで失敗）
npm run build && npm test    # 単体テスト＋ビルド成果物のスモークテスト
npm run test:watch           # ウォッチ実行
```

`tests/build-output.test.ts` はビルド成果物（`.cloudflare/output/`）を読むため、先に `npm run build` が必要です。

GitHub Actions（`.github/workflows/ci.yml`）が push（main）と全 PR で
typecheck → build → test を実行します。Dependabot の依存更新 PR はこの CI が
緑であることを確認してからマージします。方針は [ADR 0005](docs/adr/0005-ci-automated-tests.md) を参照。

---

## コンテンツの編集

本文は `src/content/**/*.md` を直接編集します（ファイル配置 = URL 階層）。

```
src/content/how-to-solve.md            → /how-to-solve/
src/content/how-to-solve/beginner.md   → /how-to-solve/beginner/
```

frontmatter 必須フィールド：

```yaml
---
title: "ページタイトル"
order: 2        # 兄弟ページ間のソート順（昇順）
---
```

ナビ・パンくず・子ページ一覧は `src/lib/nav.ts` が frontmatter とファイルパスから**ビルド時に自動導出**するため、md を追加・移動するだけで反映されます。

### 画像

記事内の画像は `src/assets/YYYY/MM/ファイル名` に置き、Markdown から相対パスで参照します。Astro の画像最適化（`imageService: 'compile'`）が有効なため、Sharp でビルド時に変換されます。カバー画像（`coverImage` frontmatter）は `<Image>` コンポーネント（`astro:assets`）で描画します。GIF はアニメーションを保持したまま通過します。

---

## Web アナリティクス（自前計測）

ファーストパーティ（自ドメイン）で計測します。第三者スクリプトゼロ・Cookie なし。
この方式を選んだ背景・検討した代替案は [ADR 0001](docs/adr/0001-web-analytics-first-party.md)・
[ADR 0002](docs/adr/0002-remove-d1-fallback.md) を参照。

| 役割 | 実体 |
|---|---|
| 送信 | `BaseLayout.astro` から `src/scripts/analytics.ts` を読み込み → `navigator.sendBeacon('/api/hit/', …)` |
| 収集 | `src/pages/api/hit.ts`（SSR）。D1 に記録 |
| 保存先 | D1 データベース `cubevoyage_analytics`（`cloudflare.config.ts` でバインド済み・無料枠） |
| 閲覧 | `src/pages/admin/analytics.astro`（SSR・Basic 認証）→ D1 を直接クエリ |

記録項目：パス / リファラのホスト / 国（`cf-ipcountry`）/ デバイス（UA から desktop・mobile）/ 画面幅。
IP アドレスやユーザー識別子は保存しません。

### ダッシュボードの閲覧

`https://cubevoyage.net/admin/analytics/` にアクセスすると Basic 認証を求められる。
ユーザー名は任意、パスワードに `ANALYTICS_DASH_KEY`（下記で設定した値）を入力する。
キーは `Authorization` ヘッダで送られ URL には載らないため、ログ・ブラウザ履歴・Referer に漏れない。
API トークンは不要（Worker が D1 バインディングを直接クエリする）。

### セットアップ（別アカウントへデプロイする場合）

Worker の名前・互換性設定・バインディングは `cloudflare.config.ts` に定義している。
別の Cloudflare アカウントへデプロイする際は、デプロイ前に同名の D1 を作成して `ANALYTICS_DB` の `id` を差し替える（D1 バインドが無いと `/api/hit` は計測イベントを保存できず、そのまま失われる）：

```bash
npx cf d1 create --name cubevoyage_analytics
# 出力されたデータベース ID を cloudflare.config.ts の ANALYTICS_DB の id に反映
npx cf d1 migrations apply <データベース ID>         # migrations/ を適用（--local でローカル）
npx cf workers secrets update ANALYTICS_DASH_KEY --worker cubevoyage   # ダッシュボード閲覧用パスワード
npm run deploy
```

---

## 動作確認のポイント

- 主要ページ・階層ナビ・パンくず・子ページ一覧が表示される
- ページ閲覧時に `/api/hit/` へビーコンが飛ぶ（DevTools の Network で 204。`/api/hit` への 308 リダイレクトが挟まらない）
