# ADR 0009: Markdown のリンク先 `@assets/...` をビルド時に配信 URL へ解決する

- ステータス: Accepted
- 日付: 2026-12-29
- 関連: Issue #70

## コンテキスト

旧 WordPress から移行した本文には、サムネイル画像を原寸画像へリンクする
`[![alt](@assets/.../x-300x225.png)](@assets/.../x.png)` という記法が 340 箇所以上あり、
PDF へのテキストリンク `[...](@assets/....pdf)` もある。

Astro の Markdown 描画は画像（`img` の `src`）だけを `astro:assets` で解決し、リンク（`a` の `href`）は
解決しない。そのため `href="@assets/..."` が HTML にそのまま残り、相対パスとして解釈されてリンク切れになっていた。

リンク先の多くはサムネイルとは別ファイル（WordPress が生成した `-300x225` などの縮小版に対する原本）であり、
壁紙配布のように原本そのものを開かせる必要があるものも含まれる。

## 検討した選択肢

1. **原寸リンクを撤廃し、`<Image>` + CSS/JS の拡大表示（lightbox）に置き換える** — 100 箇所以上の Markdown を
   書き換える必要があり、サムネイルと原本が別ファイルのケースや PDF リンクを扱えない。
2. **`astro:build:done` で HTML を書き換え、原本をコピーする** — 開発サーバーでは直らず、ハッシュ付きの
   ファイル名やキャッシュ設定（`/_astro/*` の immutable）とも揃わない。
3. **Vite の仮想モジュールでリンク先だけを `?url` import し、描画後 HTML の `href` を置き換える（採用）**

## 決定

- Vite プラグイン `src/integrations/asset-links.ts` が `src/content/**/*.md` と `src/home.md` を走査し、
  画像構文を除いたリンク先の `@assets/...` を列挙して `virtual:asset-links`（パス → 配信 URL の辞書）を生成する。
  各ファイルは `?url&no-inline` で import するため、リンクされたファイルだけが `/_astro/` に原本のまま出力される
  （小さいファイルも data: URI にしない）。
- `src/components/MarkdownContent.astro` が Markdown の描画結果を受け取り、`href="@assets/..."` を辞書で置き換える。
  Content Collection ページとトップページの本文はこのコンポーネントで包む。
- 未解決の `href="@assets/` が残らないことをビルド成果物テストで検査する。

## 影響

- 既存の Markdown は書き換え不要。新しい記事でも `[...](@assets/...)` でリンクすれば解決される。
- リンク先の原本（約 345 ファイル・約 145 MB。最大は約 10 MB の壁紙 PNG）がデプロイ対象に加わる。
  Workers の静的アセットの 1 ファイル上限（25 MiB）を超えるファイルをリンクするとデプロイできない。
- 走査は正規表現による簡易なもので、参照形式リンク（`[x]: @assets/...`）や HTML の `<a href="@assets/...">` は
  対象外。未対応の書き方は上記テストで検出される。
