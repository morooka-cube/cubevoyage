import { describe, expect, it } from "vitest";
import { extractAssetLinkPaths, normalizeAssetPath, resolveAssetHrefs } from "../src/lib/asset-links-core";

describe("extractAssetLinkPaths", () => {
  it("画像を包むリンクのリンク先だけを返す（画像の src は含めない）", () => {
    const md = "[![CO1](@assets/2016/02/CO1-150x150.gif)](@assets/2016/02/CO1.gif)";
    expect(extractAssetLinkPaths(md)).toEqual(["2016/02/CO1.gif"]);
  });

  it("単独の画像は対象外", () => {
    expect(extractAssetLinkPaths("![alt](@assets/2016/02/a.png)")).toEqual([]);
  });

  it("alt にエスケープを含む画像も対象外", () => {
    const md = "[![IMG\\_6293](@assets/2016/08/IMG_6293-300x225.png)](@assets/2016/08/IMG_6293.png)";
    expect(extractAssetLinkPaths(md)).toEqual(["2016/08/IMG_6293.png"]);
  });

  it("画像以外へのテキストリンクも返す", () => {
    expect(extractAssetLinkPaths("[PDF](@assets/2015/04/OLLpatterns.pdf)")).toEqual(["2015/04/OLLpatterns.pdf"]);
  });

  it("title 付きのリンク・画像も扱える", () => {
    const md = '[![a](@assets/x/a.png "t")](@assets/x/b.png "t")';
    expect(extractAssetLinkPaths(md)).toEqual(["x/b.png"]);
  });

  it("重複を除き、@assets 以外のリンクは無視する", () => {
    const md = "[a](@assets/x/a.pdf) [b](@assets/x/a.pdf) [c](https://example.com/a.pdf) [d](/foo/)";
    expect(extractAssetLinkPaths(md)).toEqual(["x/a.pdf"]);
  });
});

describe("resolveAssetHrefs", () => {
  const urls = { "2016/02/CO1.gif": "/_astro/CO1.abc.gif", "x/a b.pdf": "/_astro/a b.def.pdf" };

  it("登録済みのパスを配信 URL に置き換える", () => {
    const html = '<a href="@assets/2016/02/CO1.gif"><img src="/_astro/CO1.webp"></a>';
    expect(resolveAssetHrefs(html, urls)).toBe('<a href="/_astro/CO1.abc.gif"><img src="/_astro/CO1.webp"></a>');
  });

  it("パーセントエンコードされた href もデコードして照合する", () => {
    expect(resolveAssetHrefs('<a href="@assets/x/a%20b.pdf">', urls)).toBe('<a href="/_astro/a b.def.pdf">');
  });

  it("未登録のパスと @assets 以外の href はそのまま残す", () => {
    const html = '<a href="@assets/none.png"></a><a href="/foo/"></a>';
    expect(resolveAssetHrefs(html, urls)).toBe(html);
  });
});

describe("normalizeAssetPath", () => {
  it("@assets/ 接頭辞を外し、パーセントデコードする", () => {
    expect(normalizeAssetPath("@assets/x/%E7%94%BB%E5%83%8F.png")).toBe("x/画像.png");
  });

  it("不正なエスケープはそのまま返す", () => {
    expect(normalizeAssetPath("x/100%.png")).toBe("x/100%.png");
  });
});
