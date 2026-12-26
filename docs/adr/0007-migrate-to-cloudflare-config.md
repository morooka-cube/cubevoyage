# ADR 0007: @astrojs/cloudflare v15 への移行と `cloudflare.config.ts` への設定移行

- ステータス: Accepted
- 日付: 2026-12-26
- 関連: ADR 0003（ツール部分を置き換える）, ADR 0005

## コンテキスト

Dependabot PR #103（`@astrojs/cloudflare` 14.4.9 → 15.0.0）で CI が失敗した。
v15 のアダプターは Cloudflare Vite プラグイン（`@cloudflare/vite-plugin` v2）上で動き、
Worker の設定を `cloudflare.config.ts`（`cf/config`）からのみ読む。`wrangler.toml` があり
`cloudflare.config.ts` が無いと、Worker 名・バインディング・エントリポイントが黙って無視されるのを防ぐため
`astro:config:setup` フックでエラーにする。

あわせて次の点も変わる。

- ビルド出力が `dist/client` / `dist/server` から Build Output Specification
  （`.cloudflare/output/v1/workers/default/{assets,bundle}`）に変わる。`wrangler deploy` はこれを読めない。
- 生成型は `wrangler types`（`worker-configuration.d.ts`）から `cf workers types`
  （`.cloudflare/types/index.d.ts`）になる。
- 新形式の D1 バインディングには `migrations_dir` に当たる項目が無い。マイグレーションは
  `cf d1 migrations apply` が `--dir`（既定 `./migrations`）で読む。

## 検討した選択肢

1. **v14 に据え置く** — 当面の変更は不要だが、アダプターの更新が止まり、移行コストが先送りされる。
2. **`wrangler.toml` と `cloudflare.config.ts` を併存させる** — 設定の二重管理になり、どちらが効くか分かりにくい。
   `wrangler deploy` も新しい出力を読めないため、併存させる意味がない。
3. **`cloudflare.config.ts` へ全面移行し、Wrangler をやめて `cf` CLI に統一する（採用）**

## 決定

- `npx cf migrate --force` で `wrangler.toml` を `cloudflare.config.ts` へ変換し、`wrangler.toml` を削除する。
  名前・`compatibilityDate`・`compatibilityFlags`・observability・D1 バインディングを移す。
- D1 の `migrations_dir` は設定から外す。ディレクトリは引き続き `migrations/` で、`cf d1 migrations apply` の既定値と一致する。
- secret `ANALYTICS_DASH_KEY` を `bindings.secret()` として宣言する。これで生成型に含まれ、
  ADR 0003 で残した `/admin/analytics` のキャストが不要になる。
- npm スクリプトを `cf` に統一する（型生成 `cf workers types`、デプロイ `cf deploy --prebuilt`、
  プレビュー `astro preview`）。`wrangler` の devDependency は削除する。
  `cf` は devDependency に加える（`@cloudflare/vite-plugin` は `@astrojs/cloudflare` の依存として入るため直接は加えない）。
- アダプターのエラーメッセージは `npx cf migrate --bundler vite` を案内するが、導入した `cf` 1.4.0 には
  `--bundler` オプションが無いため、`--force`（検出した設定をそのまま使う）で実行した。
- ビルド成果物のスモークテスト（ADR 0005）は `.cloudflare/output/v1/workers/default/` を読む。

## 影響

### 良い点

- アダプターを最新メジャーに追従できる。
- Worker 設定が TypeScript で型検査され、secret も含めて生成型に反映される。
- 静的ファイル一式（`_headers` / `_redirects` 含む）と Worker のバインディング
  （D1・SESSION KV・ASSETS）は v14 のビルドと同じ内容になることを確認した。

### 割り切り・コスト

- Cloudflare Workers Builds（ダッシュボードの Git 連携ビルド）のデプロイコマンドを
  `npx wrangler deploy` から `npx cf deploy --prebuilt` に変える必要がある。これはリポジトリ外の設定。
- `cf` CLI は新しいツールで、コマンド体系が Wrangler と異なる（例: secret は `cf workers secrets update`）。
