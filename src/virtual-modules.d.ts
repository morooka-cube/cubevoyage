// src/integrations/asset-links.ts が提供する仮想モジュール。
// Markdown がリンク先として参照する @assets/ 以下のパス → 配信 URL の辞書。
declare module 'virtual:asset-links' {
  const urls: Readonly<Record<string, string>>;
  export default urls;
}
