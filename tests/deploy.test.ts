// @vitest-environment node
import { cp, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import composeTs from "../plugin/index.js";
import { fixture } from "./build-support.ts";

/** The output goes next to the project, so it needs a copy. Inside the fixture folder, because "compose-typescript" is found from there. */
let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(import.meta.dirname, "fixture/.deploy-"));
  await cp(fixture("api"), root, { recursive: true });
}, 60_000);
afterAll(() => rm(root, { recursive: true, force: true }));
const buildFor = (deployTo: "vercel" | "netlify" | "cloudflare", more: object = {}) =>
  build({ root, configFile: false, logLevel: "silent", plugins: [composeTs({ deployTo })], build: { emptyOutDir: true }, ...more });
const read = async (file: string) => JSON.parse(await readFile(join(root, file), "utf8"));
const load = (file: string) => import(/* @vite-ignore */ pathToFileURL(join(root, file)).href);
const isThere = (file: string) => stat(join(root, file)).then(() => true, () => false);

describe("a build for a host", () => {
  it("Vercel gets files and one function", async () => {
    await buildFor("vercel");
    const config = await read(".vercel/output/config.json");
    expect(config.version).toBe(3);
    expect(config.routes.slice(1)).toEqual([{ handle: "filesystem" }, { src: "/.*", dest: "/_page" }]);
    expect(await isThere(".vercel/output/static/index.html")).toBe(true);
    // Nothing of the server among the files.
    expect(await isThere(".vercel/output/static/handler.mjs")).toBe(false);
    const { handler: file, runtime, launcherType } = await read(".vercel/output/functions/_page.func/.vc-config.json");
    expect([runtime, launcherType]).toEqual(["nodejs22.x", "Nodejs"]);
    const { default: run } = (await load(`.vercel/output/functions/_page.func/${file}`)) as { default: RequestListener };
    const server = createServer(run).listen(0, "127.0.0.1");
    await new Promise((done) => server.once("listening", done));
    try {
      const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      expect(await (await fetch(`${at}/account`, { headers: { cookie: "user=Ana" } })).text()).toContain("Account of Ana");
      // The browser came over https, and only the header says so.
      const sent = { method: "POST", body: '{"text":"x"}', headers: { "content-type": "application/json", origin: "https://shop.test", "x-forwarded-host": "shop.test" } };
      expect((await fetch(`${at}/api/notes`, sent)).status).toBe(201);
      expect((await fetch(`${at}/api/notes`, { ...sent, headers: { ...sent.headers, origin: "https://evil.test" } })).status).toBe(403);
    } finally {
      server.close();
    }
  }, 60_000);

  it("Netlify gets a function behind the files", async () => {
    await buildFor("netlify");
    const { default: run, config } = await load(".netlify/v1/functions/compose-typescript.mjs");
    expect(config).toEqual({ path: "/*", preferStatic: true });
    const answer = await run(new Request("https://shop.test/account", { headers: { cookie: "user=Ana" } }), { ip: "1.2.3.4" });
    expect(await answer.text()).toContain("Account of Ana");
  }, 60_000);

  it("Cloudflare gets a worker and its settings", async () => {
    await buildFor("cloudflare");
    expect(await read("dist-server/wrangler.json")).toMatchObject({ main: "worker.mjs", assets: { directory: "../dist", html_handling: "drop-trailing-slash" } });
    const { default: worker } = await load("dist-server/worker.mjs");
    expect(await (await worker.fetch(new Request("https://shop.test/api/me", { headers: { cookie: "user=Ana" } }))).json()).toEqual({ user: "Ana" });
  }, 60_000);

  it("says what it cannot do", async () => {
    expect(() => composeTs({ deployTo: "heroku" as "vercel" })).toThrow('deployTo has to be "vercel", "netlify", "cloudflare", and not "heroku".');
    await expect(buildFor("vercel", { base: "/shop/" })).rejects.toThrow("works for a site of its own");
  }, 60_000);
});
