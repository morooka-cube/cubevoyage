// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  site: 'https://cubevoyage.net',
  // 既定は全ページSSG。teapot ルートのみ `export const prerender = false` で
  // オンデマンド(SSR)レンダリングし、Cloudflare 上で本物の HTTP 418 を返す。
  output: 'static',
  adapter: cloudflare({
    imageService: 'compile',
  }),
  integrations: [
    sitemap({
      // teapot(noindex) はサイトマップから除外
      filter: (page) => !page.includes('/teapot'),
    }),
  ],
  redirects: {
    '/how-to-solve/beginner': '/how-to-solve/beginner-m2l/',
  },
  // 末尾スラッシュを必須にする
  trailingSlash: 'always',
  // Astro 7 で compressHTML の既定値が 'jsx' に変更されたため、
  // v6 以前と同じ HTML 圧縮挙動を維持する
  compressHTML: true,
  build: {
    format: 'directory',
  },
  image: {
    domains: [],
    // 画像は本文幅に収まる範囲で表示し、端末に合った幅の候補（srcset）を出し分ける
    layout: 'constrained',
  },
});
