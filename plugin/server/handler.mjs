/** Pages made per request. Runs wherever Request and Response exist: Bun, Node, Deno, and edge runtimes. */
import app, { server } from "./app.mjs";
import { files } from "./files.mjs";

/** `clientAddress` is the IP address of the visitor, for limits. Only the host knows it. */
export const handler = (request, { clientAddress = null } = {}) =>
  server ? server.handle(app, request, files, undefined, { clientAddress }) : app.handle(request, files, undefined, { clientAddress });
/** The shape that Bun and Cloudflare Workers expect. */
export default { fetch: (request) => handler(request) };
