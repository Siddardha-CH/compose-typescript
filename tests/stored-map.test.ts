import { afterEach, describe, expect, it, vi } from "vitest";
import { clearStoredState, storedMapOf } from "../src/storage/index.ts";

/** happy-dom has no IndexedDB. This one knows what storedMapOf() asks for, and is as late with its answers as a browser. */
const fakeIndexedDb = () => {
  const databases = new Map<string, Map<string, unknown>>();
  const id = (key: unknown) => JSON.stringify(key);
  const inRange = (key: string, range: { name: string }) => (JSON.parse(key) as string[])[0] === range.name;
  let failNext = false;
  const later = <T>(read: () => T) => {
    const request = { result: undefined as T | undefined, error: null as unknown, onsuccess: null as null | (() => void), onerror: null as null | (() => void), onupgradeneeded: null as null | (() => void) };
    setTimeout(() => { try { request.result = read(); request.onupgradeneeded?.(); request.onsuccess?.(); } catch (error) { request.error = error; request.onerror?.(); } });
    return request;
  };
  vi.stubGlobal("IDBKeyRange", { bound: ([name]: [string]) => ({ name }) });
  vi.stubGlobal("indexedDB", {
    deleteDatabase: (name: string) => later(() => void databases.delete(name)),
    open: (name: string) => later(() => {
      if (!databases.has(name)) databases.set(name, new Map());
      return {
        createObjectStore: () => {}, close: () => {},
        transaction: () => {
          const values = databases.get(name)!;
          const draft = new Map(values);
          const sorted = (range: { name: string }) => [...values].filter(([key]) => inRange(key, range)).sort(([a], [b]) => (a < b ? -1 : 1));
          let isAborted = false;
          const transaction = {
            error: null as unknown, oncomplete: null as null | (() => void), onabort: null as null | (() => void), onerror: null,
            abort: () => { isAborted = true; },
            objectStore: () => ({
              get: (key: unknown) => later(() => values.get(id(key))),
              getAllKeys: (range: { name: string }) => later(() => sorted(range).map(([key]) => JSON.parse(key))),
              getAll: (range: { name: string }) => later(() => sorted(range).map(([, value]) => value)),
              put: (value: unknown, key: unknown) => void draft.set(id(key), structuredClone(value)),
              delete: (key: unknown) => { if (Array.isArray(key)) draft.delete(id(key)); else for (const one of [...draft.keys()]) if (inRange(one, key as { name: string })) draft.delete(one); },
            }),
          };
          setTimeout(() => {
            if (isAborted || failNext) { transaction.error = failNext ? new Error("no room") : null; failNext = false; return transaction.onabort?.(); }
            databases.set(name, draft);
            transaction.oncomplete?.();
          }, 1);
          return transaction;
        },
      };
    }),
  });
  return { databases, failNext: () => { failNext = true; } };
};
afterEach(async () => { await clearStoredState(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe.each(["in the browser", "in memory, where the browser refuses"])("storedMapOf() %s", (where) => {
  const begin = () => {
    if (where === "in the browser") return void fakeIndexedDb();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("indexedDB", { open: () => { throw new Error("blocked"); }, deleteDatabase: () => { throw new Error("blocked"); } });
  };

  it("keeps values by key, in the order of the keys, apart from other maps", async () => {
    begin();
    const [drafts, other] = [storedMapOf<{ text: string }>("drafts"), storedMapOf<number>("other")];
    await drafts.setAll([["b", { text: "B" }], ["a", { text: "A" }]]);
    await other.set("a", 1);
    expect(await drafts.entries()).toEqual([["a", { text: "A" }], ["b", { text: "B" }]]);
    expect([await drafts.keys(), await drafts.get("b"), await drafts.get("c"), await other.get("a")]).toEqual([["a", "b"], { text: "B" }, undefined, 1]);
    await drafts.delete("a");
    expect(await drafts.keys()).toEqual(["b"]);
    await drafts.clear();
    expect([await drafts.entries(), await other.keys()]).toEqual([[], ["a"]]);
  });

  it("is empty after signing out", async () => {
    begin();
    const map = storedMapOf<number>("x");
    await map.set("a", 1);
    await clearStoredState();
    expect(await map.keys()).toEqual([]);
  });
});

it("says when there is no room, and writes all or nothing", async () => {
  const browser = fakeIndexedDb();
  const map = storedMapOf<unknown>("x");
  await map.set("a", 1);
  browser.failNext();
  await expect(map.set("b", 2)).rejects.toThrow("no room");
  await expect(map.setAll([["c", 3], ["d", () => {}]])).rejects.toThrow();
  expect(await map.keys()).toEqual(["a"]);
});
