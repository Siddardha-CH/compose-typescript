import { ScriptNonce } from "../router/request-values.ts";
import { middleware, type Middleware } from "./middleware.ts";

/** What the page may load, by directive: `{ "img-src": ["'self'", "https://images.test"] }`. */
export type PolicySources = Record<string, readonly string[]>;

const nonce = (): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));

/**
 * Tells browsers to run only the scripts of this site, so text that somebody got into a page cannot become a program:
 *
 *   export default createServer({ middleware: [contentSecurityPolicy({ "connect-src": ["'self'", "https://api.test"] })] });
 *
 * What is named replaces the default for that directive. The few scripts and styles inside a page carry a number that is new every time;
 * for one of your own, `get(ScriptNonce)` in load() has it. Only for pages with `rendering = "server"`, the others get their headers from the
 * host. Not in the dev server, which adds scripts to a page itself.
 */
// @__NO_SIDE_EFFECTS__
export const contentSecurityPolicy = (sources: PolicySources = {}): Middleware => middleware(async ({ set, kind }, next) => {
  if (import.meta.env.DEV || kind === "api") return next();
  const own = `'nonce-${nonce()}'`;
  set(ScriptNonce, own.slice("'nonce-".length, -1));
  const answer = await next();
  if (!answer.headers.get("content-type")?.startsWith("text/html")) return answer;
  const policy: PolicySources = {
    "default-src": ["'self'"], "script-src": ["'self'", own], "style-src": ["'self'", own],
    // For the style attribute, which Modifier.style() writes. It cannot load or run anything.
    "style-src-attr": ["'unsafe-inline'"], "img-src": ["'self'", "data:", "blob:"], "media-src": ["'self'", "blob:"],
    "object-src": ["'none'"], "base-uri": ["'self'"], "form-action": ["'self'"], "frame-ancestors": ["'self'"],
    ...sources,
  };
  for (const name of ["script-src", "style-src"]) if (sources[name]) policy[name] = [...sources[name], own];
  answer.headers.set("Content-Security-Policy", Object.entries(policy).map(([name, values]) => [name, ...values].join(" ")).join("; "));
  return answer;
});
