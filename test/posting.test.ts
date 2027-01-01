import assert from "node:assert/strict";
import { test } from "node:test";
import { postingText, publicUrl } from "../src/server/posting.ts";

test("求人ページから本文と構造化データを取り出す", () => {
  const body = "モバイルアプリの設計と開発を担当します。".repeat(12);
  const text = postingText(`<title>求人</title><script type="application/ld+json">{"@type":"JobPosting","title":"モバイルエンジニア","hiringOrganization":{"name":"架空株式会社"},"description":"<p>設計</p><p>開発</p>"}</script><nav>メニュー</nav><main><h1>募集</h1><p>${body}</p><script>alert(1)</script></main>`);
  assert.match(text, /会社: 架空株式会社/); assert.match(text, /設計\n開発/); assert.match(text, /募集\n/);
  assert.doesNotMatch(text, /メニュー|alert/);
  assert.throws(() => postingText("<main>ログイン</main>"), /ログインが必要/);
});
test("社内や自分のパソコンのアドレスは読み込まない", () => {
  for (const url of ["http://localhost/", "http://127.0.0.1/", "http://10.0.0.1/", "http://192.168.1.1/", "http://169.254.169.254/", "http://[::1]/", "http://printer.local/", "http://2130706433/", "https://user:pass@example.com/", "https://example.com:8443/", "file:///etc/passwd"])
    assert.throws(() => publicUrl(url), /公開/, url);
  assert.equal(publicUrl("https://example.com/jobs/1#top").href, "https://example.com/jobs/1");
});
