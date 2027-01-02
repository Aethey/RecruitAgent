// Hash routes: #/applications/abc/mail?purpose=followup
import { useEffect, useState } from "preact/hooks";

export type Route = { path: string; parts: string[]; query: URLSearchParams };
export function parseRoute(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?", 2);
  const parts = path.split("/").filter(Boolean).map((part) => { try { return decodeURIComponent(part); } catch { return part; } });
  return { path: `/${parts.join("/")}`, parts, query: new URLSearchParams(query) };
}
export const go = (hash: string) => { location.hash = hash; };
/** For steps that should not stay in the history. */
export const replaceRoute = (hash: string) => location.replace(hash);

export function useRoute(): Route {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const change = () => setHash(location.hash);
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  return parseRoute(hash);
}
