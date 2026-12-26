import { bindings, defineConfig } from 'cf/config';

// Cloudflare Worker の設定（名前・互換性・バインディング）。
// D1 マイグレーションは `migrations/` に置き、`cf d1 migrations apply` が既定でこのディレクトリを読む。
export default defineConfig({
  worker: {
    name: 'cubevoyage',
    compatibilityDate: '2025-06-01',
    compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
    // Workers Logs を有効化。headSamplingRate = 1 で全リクエストのログを記録する。
    observability: {
      enabled: true,
      headSamplingRate: 1,
    },
    env: {
      // 自前 Web アナリティクス（ファーストパーティ計測）の保存先 D1。
      // /api/hit が記録し、/admin/analytics が集計を表示する。
      ANALYTICS_DB: bindings.d1({
        name: 'cubevoyage_analytics',
        id: '970a406a-beaf-4f46-9a4f-de693d69eb5b',
      }),
      // /admin/analytics の閲覧キー（`cf` / ダッシュボードで secret として設定する）
      ANALYTICS_DASH_KEY: bindings.secret(),
    },
  },
});
