import { jsonAnswer } from "./api-route.ts";
import { middleware, type Middleware, type MiddlewareOptions } from "./middleware.ts";

export interface RateLimitOptions {
  /** How often the same visitor may do it. */
  max: number;
  /** In which time. After that the count begins anew. */
  perSeconds: number;
}
export interface RateLimiter {
  /**
   * Counts one more. 0 means go on, anything else is how many seconds to wait. `visitor` is `clientAddress`, or something better such as the
   * id of an account.
   */
  take(visitor: string | null): number;
}
export interface RateLimitMiddlewareOptions extends RateLimitOptions, MiddlewareOptions {
  /** Only for these, such as ["POST"]. Default: all */
  methods?: readonly string[];
}

/** More than that at once is an attack, and must not fill the memory. */
const MOST_VISITORS = 50_000;

/** Whoever has an IPv6 address has 2^64 of them, so the network counts. IPv4 stays as it is, however it is written. */
const visitorOf = (address: string): string => {
  const ipv4 = /^(?:::ffff:)?(\d+(?:\.\d+){3})$/i.exec(address)?.[1];
  if (ipv4 || !/^[\da-f:.]*:[\da-f:.]*(%.*)?$/i.test(address)) return ipv4 ?? address;
  const [start, end] = address.split("%")[0].split("::").map((part) => (part ? part.split(":") : []));
  const missing = end ? Math.max(0, 8 - start.length - end.length) : 0;
  return [...start, ...Array<string>(missing).fill("0"), ...(end ?? [])].slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":");
};

/**
 * For something that should not happen too often, such as signing in, in an action or a route:
 *
 *   const attempts = createRateLimiter({ max: 8, perSeconds: 600 });
 *
 *   signIn: formAction(account, async (values, { clientAddress }) => {
 *     if (attempts.take(clientAddress)) return { errors: { "": "Too many attempts. Try again in a few minutes." } };
 *   }),
 *
 * It counts in the memory of this program. Several of them, and hosts that start one for every request, each count on their own.
 */
// @__NO_SIDE_EFFECTS__
export const createRateLimiter = ({ max, perSeconds }: RateLimitOptions): RateLimiter => {
  const counts = new Map<string, { count: number; until: number }>();
  let hasWarned = false;
  let sweepAt = 0;
  return {
    take(visitor) {
      if (visitor === null) {
        if (!hasWarned) console.warn("Nothing is limited here, because the host does not say who is asking. Pass it on: handler(request, { clientAddress }).");
        hasWarned = true;
        return 0;
      }
      const now = Date.now();
      if (now >= sweepAt) {
        for (const [name, { until }] of counts) if (until <= now) counts.delete(name);
        sweepAt = now + perSeconds * 1000;
      }
      const name = visitorOf(visitor);
      const known = counts.get(name);
      if (!known || known.until <= now) {
        counts.delete(name);
        if (counts.size >= MOST_VISITORS) counts.delete(counts.keys().next().value!);
        counts.set(name, { count: 1, until: now + perSeconds * 1000 });
        return 0;
      }
      known.count++;
      return known.count > max ? Math.ceil((known.until - now) / 1000) : 0;
    },
  };
};

/**
 * The same for whole addresses: `middleware: [rateLimit({ on: "/api/**", max: 100, perSeconds: 60 })]`. Too many get 429, with the time to wait
 * in `Retry-After`.
 */
// @__NO_SIDE_EFFECTS__
export const rateLimit = ({ on, methods, ...options }: RateLimitMiddlewareOptions): Middleware => {
  const limiter = createRateLimiter(options);
  return middleware({ on }, ({ request, clientAddress, kind }, next) => {
    const wait = !methods || methods.includes(request.method) ? limiter.take(clientAddress) : 0;
    if (!wait) return next();
    const headers = { "Retry-After": String(wait), "Cache-Control": "no-store" };
    if (kind === "api" || request.headers.get("accept") === "application/json") return jsonAnswer({ error: "Too many requests" }, 429, headers);
    return new Response("Too many requests. Please try again later.", { status: 429, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  });
};
