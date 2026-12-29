// Markdown のリンク先（`[text](@assets/...)`）を src/assets/ の配信 URL に解決するための純粋関数。
// 画像（`![alt](@assets/...)`）の src は Astro の画像最適化が解決するため対象外。
// Vite プラグイン（src/integrations/asset-links.ts）と描画コンポーネント
// （src/components/MarkdownContent.astro）から使う。

const ASSET_DIR_PREFIX = '@assets/';

// 画像構文 `![alt](@assets/path "title")`。alt 内の `\_` などのエスケープも許容する
const IMAGE_SYNTAX = /!\[(?:[^\]\\]|\\.)*\]\(\s*@assets\/[^)\s]+(?:\s+"[^"]*")?\s*\)/g;
// リンク構文のリンク先部分 `](@assets/path`
const LINK_TARGET = /\]\(\s*@assets\/([^)\s]+)/g;
// 描画後 HTML の未解決リンク `href="@assets/path"`
const UNRESOLVED_HREF = /href="@assets\/([^"]+)"/g;

/** Markdown 本文から、画像以外のリンク先として参照されている @assets/ 配下のパスを列挙する（重複なし・出現順）。 */
export function extractAssetLinkPaths(markdown: string): string[] {
  const withoutImages = markdown.replace(IMAGE_SYNTAX, '');
  const paths = [...withoutImages.matchAll(LINK_TARGET)].map((m) => normalizeAssetPath(m[1]));
  return [...new Set(paths)];
}

/** 描画後 HTML の `href="@assets/..."` を `urls`（@assets/ 以下のパス → 配信 URL）で置き換える。未登録のパスはそのまま残す。 */
export function resolveAssetHrefs(html: string, urls: Readonly<Record<string, string>>): string {
  return html.replace(UNRESOLVED_HREF, (full, rawPath: string) => {
    const url = urls[normalizeAssetPath(decodeHtmlAttr(rawPath))];
    return url === undefined ? full : `href="${encodeHtmlAttr(url)}"`;
  });
}

/** `@assets/` 以下のパスを辞書のキー形式（パーセントデコード済み）にそろえる。 */
export function normalizeAssetPath(path: string): string {
  const withoutPrefix = path.startsWith(ASSET_DIR_PREFIX) ? path.slice(ASSET_DIR_PREFIX.length) : path;
  try {
    return decodeURI(withoutPrefix);
  } catch {
    return withoutPrefix;
  }
}

function decodeHtmlAttr(value: string): string {
  return value
    .replace(/&(?:quot|#x22|#34);/g, '"')
    .replace(/&(?:apos|#x27|#39);/g, "'")
    .replace(/&(?:amp|#x26|#38);/g, '&');
}

function encodeHtmlAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}
