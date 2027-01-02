// Reads a public job posting. Private and local addresses are refused, and the
// checked address is pinned so that DNS cannot change between check and request.
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { parse, type DefaultTreeAdapterTypes as Tree } from "parse5";
import { AppError } from "./errors.ts";

const MAX_BYTES = 4_000_000, MAX_TEXT = 40_000;
const PASTE = "ページの本文をコピーして貼り付けてください。";

export function publicIPv4(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split(".").map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
}
export function publicUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new AppError(400, "URL の形式が正しくありません。"); }
  const host = url.hostname;
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || (url.port && !["80", "443"].includes(url.port)) ||
    !host.includes(".") || host.includes(":") || /\.(?:localhost|local|internal)$/.test(host) || (isIP(host) && !publicIPv4(host)))
    throw new AppError(400, "公開されている求人ページの URL だけ読み込めます。");
  url.hash = "";
  return url;
}

const SKIP = new Set(["script", "style", "noscript", "nav", "header", "footer", "svg", "template", "iframe", "form", "button"]);
const BLOCK = new Set(["p", "li", "h1", "h2", "h3", "h4", "h5", "section", "article", "div", "tr", "dt", "dd", "br", "table", "ul", "ol"]);
const isElement = (node: Tree.Node): node is Tree.Element => "tagName" in node;
const attribute = (node: Tree.Element, name: string) => node.attrs.find(a => a.name === name)?.value;
function textOf(node: Tree.Node, all = false): string {
  if (node.nodeName === "#text") return (node as Tree.TextNode).value;
  if (isElement(node) && !all && (SKIP.has(node.tagName) || attribute(node, "hidden") !== undefined || attribute(node, "aria-hidden") === "true")) return "";
  const inner = "childNodes" in node ? node.childNodes.map(child => textOf(child, all)).join("") : "";
  return isElement(node) && BLOCK.has(node.tagName) ? `\n${inner}\n` : inner;
}
function find(node: Tree.Node, test: (node: Tree.Element) => boolean): Tree.Element[] {
  const found = isElement(node) && test(node) ? [node] : [];
  return "childNodes" in node ? [...found, ...node.childNodes.flatMap(child => find(child, test))] : found;
}
const tidy = (text: string) => text.replace(/[ \t\u00a0\u3000]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim();
const htmlText = (html: string) => tidy(textOf(parse(html)));

/** schema.org JobPosting, which most Japanese job boards publish for search engines. */
function jobPostings(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(jobPostings);
  if (!value || typeof value !== "object") return [];
  const item = value as Record<string, any>;
  if (item["@type"] !== "JobPosting") return jobPostings(item["@graph"]);
  const pick = (v: unknown) => typeof v === "string" ? htmlText(v) : v ? JSON.stringify(v) : "";
  return [[
    ["職種", pick(item.title)], ["会社", pick(item.hiringOrganization?.name ?? item.hiringOrganization)], ["内容", pick(item.description)],
    ["応募資格", pick(item.qualifications)], ["スキル", pick(item.skills)], ["給与", pick(item.baseSalary)], ["勤務地", pick(item.jobLocation)], ["勤務形態", pick(item.jobLocationType)],
  ].filter(([, text]) => text).map(([label, text]) => `${label}: ${text}`).join("\n")];
}
export function postingText(html: string): string {
  const document = parse(html);
  const structured = find(document, n => n.tagName === "script" && attribute(n, "type") === "application/ld+json")
    .flatMap(node => { try { return jobPostings(JSON.parse(textOf(node, true))); } catch { return []; } });
  const title = find(document, n => n.tagName === "title")[0];
  const main = find(document, n => n.tagName === "main" || attribute(n, "role") === "main")[0] ?? find(document, n => n.tagName === "article")[0] ?? document;
  const body = tidy(textOf(main));
  if (!structured.length && (body.length < 200 || /^(?:access denied|just a moment|sign in|ログイン)/i.test(body)))
    throw new AppError(422, `このページはログインが必要か、本文を取得できません。${PASTE}`);
  return [title ? tidy(textOf(title)) : "", ...structured, body].filter(Boolean).join("\n\n").slice(0, MAX_TEXT);
}

export type Page = { redirect?: string; data: Buffer; mime: string; charset: string };
async function get(url: URL): Promise<Page> {
  const addresses = await lookup(url.hostname, { all: true, family: 4 }).catch(() => []);
  if (!addresses.length) throw new AppError(422, "ページが見つかりません。URL を確認してください。");
  if (addresses.some(a => !publicIPv4(a.address))) throw new AppError(400, "公開されている求人ページの URL だけ読み込めます。");
  return new Promise<Page>((resolve, reject) => {
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
      family: 4,
      headers: { Accept: "text/html,text/plain", "Accept-Language": "ja", "Accept-Encoding": "identity", "User-Agent": "Mozilla/5.0 (compatible; JobPostingReader/2.0)" },
      lookup: (_host, options, callback) => options.all
        ? (callback as unknown as (error: null, list: { address: string; family: number }[]) => void)(null, [{ address: addresses[0].address, family: 4 }])
        : callback(null, addresses[0].address, 4),
    }, response => {
      const status = response.statusCode ?? 500, type = response.headers["content-type"] ?? "";
      const page = { data: Buffer.alloc(0), mime: type.split(";")[0].trim().toLowerCase(), charset: /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? "" };
      if (status >= 300 && status < 400 && response.headers.location) { response.resume(); resolve({ ...page, redirect: response.headers.location }); return; }
      if (status >= 400) { response.resume(); reject(new AppError(422, `ページを読み込めませんでした（${status}）。${PASTE}`)); return; }
      const chunks: Buffer[] = []; let length = 0;
      response.on("data", (chunk: Buffer) => { length += chunk.length; if (length > MAX_BYTES) request.destroy(new AppError(422, `ページが大きすぎます。${PASTE}`)); else chunks.push(chunk); });
      response.on("end", () => resolve({ ...page, data: Buffer.concat(chunks) }));
      response.on("error", reject);
    });
    const timer = setTimeout(() => request.destroy(new AppError(504, `ページの読み込みに時間がかかりすぎています。${PASTE}`)), 15_000);
    request.on("close", () => clearTimeout(timer));
    request.on("error", error => reject(error instanceof AppError ? error : new AppError(422, `ページに接続できませんでした。${PASTE}`)));
    request.end();
  });
}
export type PostingReader = (url: string) => Promise<string>;
export const readPosting: PostingReader = value => followPage(value, get);
export async function followPage(value: string, get: (url: URL) => Promise<Page>): Promise<string> {
  let url = publicUrl(value);
  for (let hop = 0; hop < 5; hop++) {
    const page = await get(url);
    if (page.redirect) {
      // Parsed here, where a broken address is an ordinary failure, not in the response callback.
      if (!URL.canParse(page.redirect, url)) throw new AppError(422, `ページの転送先を読み取れません。${PASTE}`);
      url = publicUrl(new URL(page.redirect, url).href); continue;
    }
    if (!/^(?:text\/html|application\/xhtml\+xml|text\/plain)$/.test(page.mime)) throw new AppError(422, `この形式のページは読み込めません。${PASTE}`);
    const charset = page.charset || /<meta[^>]+charset=["']?([\w-]+)/i.exec(page.data.subarray(0, 2048).toString("latin1"))?.[1] || "utf-8";
    let text: string;
    try { text = new TextDecoder(charset).decode(page.data); } catch { text = page.data.toString("utf8"); }
    return page.mime === "text/plain" ? text.slice(0, MAX_TEXT) : postingText(text);
  }
  throw new AppError(422, `リダイレクトが多すぎます。${PASTE}`);
}
