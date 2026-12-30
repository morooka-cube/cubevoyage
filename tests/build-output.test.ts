// ビルド成果物（.cloudflare/output/）のスモークテスト。
// 依存パッケージ更新でルーティング・画像最適化・サイトマップ等が壊れていないかを検出する。
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { PRIMARY_SLUGS, SITE } from "../src/lib/site";

const root = fileURLToPath(new URL("..", import.meta.url));
// Cloudflare Vite プラグインが出力する Build Output Specification（v1）の Worker ディレクトリ
const workerDir = `${root}.cloudflare/output/v1/workers/default`;
const clientDir = `${workerDir}/assets`;
const serverDir = `${workerDir}/bundle`;
const contentDir = `${root}src/content`;

const read = (relPath: string) => readFileSync(`${clientDir}/${relPath}`, "utf8");

// HTML 断片から href 属性を出現順に取り出す
function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
}

// 指定要素のブロックを切り出す（ネストしない要素のみ対象）
function block(html: string, openTag: string, tagName: string): string {
  const start = html.indexOf(openTag);
  expect(start, `${openTag} が見つからない`).toBeGreaterThanOrEqual(0);
  const end = html.indexOf(`</${tagName}>`, start);
  expect(end, `${openTag} が閉じられていない`).toBeGreaterThan(start);
  return html.slice(start, end);
}

// src/content/**/*.md を再帰列挙し、URL パス（先頭・末尾スラッシュ付き）に変換する
function contentUrlPaths(dir = contentDir, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return contentUrlPaths(`${dir}/${entry.name}`, `${prefix}${entry.name}/`);
    }
    if (!entry.name.endsWith(".md")) return [];
    return [`/${prefix}${entry.name.slice(0, -".md".length)}/`];
  });
}

beforeAll(() => {
  if (!existsSync(clientDir)) {
    throw new Error(
      ".cloudflare/output/ が見つかりません。`npm run build` を実行してからテストしてください。"
    );
  }
});

describe("ページ生成", () => {
  it("トップページにサイトタイトルと canonical が出力される", () => {
    const html = read("index.html");
    expect(html).toContain(`<title>${SITE.title}`);
    expect(html).toContain('<link rel="canonical" href="https://cubevoyage.net/">');
  });

  it("404 ページが生成される", () => {
    expect(existsSync(`${clientDir}/404.html`)).toBe(true);
  });

  it("すべての md がディレクトリ形式（末尾スラッシュ）で出力される", () => {
    const urlPaths = contentUrlPaths();
    expect(urlPaths.length).toBeGreaterThan(50);
    const missing = urlPaths.filter(
      (p) => !existsSync(`${clientDir}${p}index.html`)
    );
    expect(missing).toEqual([]);
  });

  it("主要ナビのリンクがヘッダーに出力される", () => {
    const html = read("index.html");
    for (const slug of PRIMARY_SLUGS) {
      expect(html).toContain(`href="/${slug}"`);
    }
  });

  it("下層ページのパンくずにホーム〜親ページが並ぶ", () => {
    const html = read("how-to-solve/beginner-m2l/step1/index.html");
    const breadcrumbs = block(html, '<nav class="breadcrumbs"', "nav");
    expect(hrefs(breadcrumbs)).toEqual([
      "/",
      "/how-to-solve",
      "/how-to-solve/beginner-m2l",
    ]);
    // 現在ページはリンクにしない
    expect(breadcrumbs).toContain('<span aria-current="page">ステップ１');
  });

  it("トップレベルページのパンくずはホームのみ", () => {
    const breadcrumbs = block(
      read("how-to-solve/index.html"),
      '<nav class="breadcrumbs"',
      "nav"
    );
    expect(hrefs(breadcrumbs)).toEqual(["/"]);
  });

  it("ヘッダーのドロップダウンに子ページが order 順で並ぶ", () => {
    const navItem = block(
      read("index.html"),
      '<div class="dropdown">',
      "div"
    );
    expect(hrefs(navItem)).toEqual([
      "/how-to-solve/beginner-m2l",
      "/how-to-solve/intermediate-m2l",
      "/how-to-solve/intermediate",
      "/how-to-solve/advanced",
      "/how-to-solve/advice",
    ]);
  });
});

describe("SSR ルート", () => {
  it("teapot は事前レンダリングされない", () => {
    expect(existsSync(`${clientDir}/teapot`)).toBe(false);
  });

  it("Worker（SSR エントリ）がビルドされる", () => {
    expect(existsSync(`${serverDir}/entry.mjs`)).toBe(true);
  });
});

describe("サイトマップ / robots", () => {
  it("sitemap が生成される", () => {
    expect(existsSync(`${clientDir}/sitemap-index.xml`)).toBe(true);
    expect(read("sitemap-0.xml")).toContain("<loc>https://cubevoyage.net/</loc>");
  });

  it("sitemap に teapot を含めない", () => {
    expect(read("sitemap-0.xml")).not.toContain("/teapot");
  });

  it("robots.txt が sitemap を指す", () => {
    expect(read("robots.txt")).toContain(
      "Sitemap: https://cubevoyage.net/sitemap-index.xml"
    );
  });
});

describe("Cloudflare 向け出力", () => {
  it("astro.config のリダイレクトが _redirects に出力される", () => {
    expect(read("_redirects")).toMatch(
      /^\/how-to-solve\/beginner\/[ \t]+\/how-to-solve\/beginner-m2l\/[ \t]+301$/m
    );
  });

  it("_astro/* に immutable な Cache-Control が付く", () => {
    // ルール行の直下に、そのルールに属するヘッダー行が続くことを確認する
    expect(read("_headers")).toMatch(
      /^\/_astro\/\*\n[ \t]+Cache-Control: public, max-age=31536000, immutable$/m
    );
  });
});

describe("画像最適化", () => {
  const assets = () => readdirSync(`${clientDir}/_astro`);

  it("ビルド時に webp へ変換される", () => {
    expect(assets().filter((f) => f.endsWith(".webp")).length).toBeGreaterThan(100);
  });

  it("GIF はアニメーション保持のため gif のまま出力される", () => {
    expect(assets().some((f) => f.endsWith(".gif"))).toBe(true);
  });
});

describe("@assets へのリンク", () => {
  const pages = () => contentUrlPaths().map((p) => ({ path: p, html: read(`${p.slice(1)}index.html`) }));

  it("href に @assets/ が未解決のまま残らない", () => {
    const unresolved = pages().filter(({ html }) => html.includes('href="@assets/'));
    expect(unresolved.map(({ path }) => path)).toEqual([]);
  });

  it("サムネイル画像のリンク先が原寸ファイルとして出力される", () => {
    const html = read("speedcubing/other/megaminx/block-building/index.html");
    expect(html).toMatch(/<a href="\/_astro\/IMG_6293\.[\w-]+\.png"><img [^>]*src="\/_astro\/IMG_6293-300x225\.[^"]+\.webp"/);
  });

  it("解決したリンク先ファイルがすべて存在する", () => {
    const targets = new Set(pages().flatMap(({ html }) => hrefs(html).filter((h) => h.startsWith("/_astro/"))));
    expect(targets.size).toBeGreaterThan(50);
    expect([...targets].filter((t) => !existsSync(`${clientDir}${t}`))).toEqual([]);
  });
});

describe("アナリティクス計測", () => {
  // 送信先は trailingSlash: 'always' に合わせた末尾スラッシュ付きの /api/hit/
  const quotedEndpoint = (path: string) => new RegExp(`["'\`]${path}["'\`]`);

  it.each(["index.html", "how-to-solve/index.html"])(
    "%s に末尾スラッシュ付きのビーコン送信先が埋め込まれる",
    (file) => {
      const html = read(file);
      expect(html).toMatch(quotedEndpoint("/api/hit/"));
      expect(html).not.toMatch(quotedEndpoint("/api/hit"));
    },
  );
});
