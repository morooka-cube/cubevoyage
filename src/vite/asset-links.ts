// 仮想モジュール `virtual:asset-links` を提供する Vite プラグイン。
// Markdown（src/content/**/*.md と src/home.md）がリンク先として参照する src/assets/ 配下の
// ファイルだけを `?url` で import し、「@assets/ 以下のパス → 配信 URL」の辞書を default export する。
// リンクされたファイルだけがビルド成果物（/_astro/）に原本のまま出力される。
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { extractAssetLinkPaths } from '../lib/asset-links-core';

const VIRTUAL_ID = 'virtual:asset-links';
const RESOLVED_ID = `\0${VIRTUAL_ID}`;

export function assetLinks(): Plugin {
  let root = process.cwd();
  const contentDir = () => join(root, 'src/content');
  const assetsDir = () => join(root, 'src/assets');
  const markdownFiles = () => [...listMarkdown(contentDir()), join(root, 'src/home.md')].filter(existsSync);

  return {
    name: 'cubevoyage:asset-links',
    configResolved(config) {
      root = config.root;
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },
    load(id) {
      if (id !== RESOLVED_ID) return undefined;
      const paths = new Set<string>();
      for (const file of markdownFiles()) {
        this.addWatchFile(file);
        for (const path of extractAssetLinkPaths(readFileSync(file, 'utf8'))) paths.add(path);
      }
      const entries = [...paths].sort().filter((path) => {
        if (existsSync(join(assetsDir(), path))) return true;
        this.warn(`リンク先の @assets/${path} が src/assets/ に存在しない`);
        return false;
      });
      // no-inline: 小さいファイルも data: URI にせずファイルとして出力する（リンク先として開けるように）
      const imports = entries.map(
        (path, i) => `import u${i} from ${JSON.stringify(`/src/assets/${path}?url&no-inline`)};`,
      );
      const table = entries.map((path, i) => `  ${JSON.stringify(path)}: u${i},`);
      return `${imports.join('\n')}\nexport default {\n${table.join('\n')}\n};\n`;
    },
    configureServer(server) {
      // Markdown の変更は load 内の addWatchFile で追跡される。
      // ここでは Markdown・リンク先ファイルの追加/削除時に辞書を作り直し、ページを再読み込みする
      const isTarget = (file: string) =>
        (file.startsWith(contentDir()) && file.endsWith('.md')) ||
        file === join(root, 'src/home.md') ||
        file.startsWith(assetsDir());
      const rebuild = (file: string) => {
        if (!isTarget(file)) return;
        for (const env of Object.values(server.environments)) {
          const mod = env.moduleGraph.getModuleById(RESOLVED_ID);
          if (mod) env.moduleGraph.invalidateModule(mod);
        }
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', rebuild);
      server.watcher.on('unlink', rebuild);
    },
  };
}

function listMarkdown(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => join(dir, name));
}
