# ADR 0008: TypeScript 7 への移行と `.astro` 型チェックの content mapper 化

- ステータス: Accepted
- 日付: 2026-12-26
- 関連: ADR 0005（型チェックの手段を置き換える）

## コンテキスト

Dependabot PR #102（`typescript` 6.0.3 → 7.1.2）で CI が `npm ci` の段階で失敗した。
`.astro` の型チェックに使っていた `@astrojs/check`（最新 0.9.12）は peerDependencies が
`typescript@^5.0.0 || ^6.0.0` で、TypeScript 7 と同時にインストールできない。

TypeScript 7 では `@astrojs/check` が動かないという報告（withastro/astro#17268）は
`triage: unable to fix` でクローズされている。Astro 側は代わりに、TypeScript 7.1 の
content mapper 機能を使う `@astrojs/ts-content-mapper` を提供している。これを使うと
`tsc` 自身が `.astro` を TSX に変換して型チェックする。

## 検討した選択肢

1. **TypeScript 6 に据え置き、Dependabot で `typescript` のメジャー更新を無視する** —
   当面の変更は無いが、`@astrojs/check` が TypeScript 7 に対応する見込みが無いため、
   いずれ同じ移行が必要になる。
2. **`--legacy-peer-deps` で `@astrojs/check` と TypeScript 7 を併用する** —
   `astro check` が TypeScript 7 を検出できず動かない（#17268）。
3. **`@astrojs/check` を外し、`tsc` + `@astrojs/ts-content-mapper` で型チェックする（採用）**

## 決定

- `typescript` を `^7.1.2` に上げ、`@astrojs/check` を削除して `@astrojs/ts-content-mapper` を devDependency に加える。
- `tsconfig.json` の `contentMappers` に `.astro` 用の mapper を登録する。
- `npm run typecheck` を `cf workers types && astro sync && tsc --noEmit --runExternalCode` にする。
  - `astro sync` は `.astro/types.d.ts`（`astro:content` などの型）を生成する。`astro check` は内部で
    これを実行していたが、`tsc` は実行しないため明示する。
  - `--runExternalCode` は content mapper（`node_modules` 内のコード）の実行を許可するフラグで、TypeScript が必須にしている。
- TypeScript 7 で廃止された `compilerOptions.baseUrl` を削除する。`paths` は `./` 始まりの相対パスなので、
  `tsconfig.json` の位置を基準に同じ場所を指す。
- `package.json` の `overrides` で `@astrojs/astro2tsx` 配下の `@emnapi/runtime` を `2.0.0-beta.3` に固定する。
  - `@astrojs/astro2tsx` 0.1.6 は `@emnapi/core` / `@emnapi/runtime` 2.0.0-beta.3 に依存するが、
    `@napi-rs/wasm-runtime` の peer 解決で `sharp` 由来の `@emnapi/runtime` 1.x が使われる。
    すると WASM モジュールのエクスポートが登録されず、すべての `.astro` で
    `convertToTsx is not a function`（astro1001）になる。
    上流では withastro/compiler-rs#258 で報告済み（未解決）。修正 PR withastro/compiler-rs#265 は
    ローダーが `@emnapi/core` / `@emnapi/runtime` を自身の依存から直接読み込むように変える（2026-12-26 時点で未マージ）。
  - `overrides` のスコープを `@astrojs/astro2tsx` 配下に限定する。他の WASM ビルド（`sharp` など）は自身の配下にある 1.x を使い続ける。

## 影響

### 良い点

- TypeScript の最新メジャーに追従できる。
- `.astro` と `.ts` を 1 回の `tsc` でまとめて検査できる。frontmatter・テンプレート式・
  コンポーネントの props の型エラーを、正しい行番号で検出することを確認した。

### 割り切り・コスト

- `@astrojs/ts-content-mapper` は 0.x で、Astro 本体への同梱（withastro/astro#17852）もまだ途中。
  挙動が変わる可能性がある。
- `astro check` が出していた hint（非推奨 API の利用など）は `tsc` では出ない。型エラーだけを報告する。
- `overrides` は withastro/compiler-rs#265 を含む `@astrojs/astro2tsx` がリリースされたら不要になる。
  修正が 0.1.x で出れば、`@astrojs/ts-content-mapper` の `^0.1.6` 指定のままロックファイルの更新で取り込める
  （0.2 以降なら `@astrojs/ts-content-mapper` の更新も要る）。取り込む際は override を削除して `npm install` で
  ロックファイルを更新し、`npm ci` から typecheck まで通ることを確認する。
- override を残している間に `@astrojs/astro2tsx` の `@emnapi/runtime`（または `@emnapi/core`）が別バージョンに上がると、
  固定値とずれて再び `convertToTsx is not a function` になる。その場合は固定値を `@astrojs/astro2tsx` の依存に合わせる
  （#265 を含む版なら override を外す）。
- エディタ（VS Code の Astro 拡張）の型チェックは別系統で、この変更の対象外。
