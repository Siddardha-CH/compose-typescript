import { keyOf } from "./browser-storage.ts";

/** Everything that storedMapOf() keeps is in one database, so that signing out can take it away as a whole. */
const DATABASE = keyOf("maps");
const STORE = "values";
/** A module is shared by all visitors on a server, so there nothing is kept. */
const isBrowser = typeof document !== "undefined";

export interface StoredMap<T> {
  get(key: string): Promise<T | undefined>;
  /** Fails when there is no room left. */
  set(key: string, value: T): Promise<void>;
  /** All of them or none. */
  setAll(entries: Iterable<readonly [key: string, value: T]>): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
  /** In the order of the keys. */
  entries(): Promise<[key: string, value: T][]>;
  clear(): Promise<void>;
}

const answerOf = <V>(request: IDBRequest<V>): Promise<V> => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const doneWith = (transaction: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
  transaction.oncomplete = () => resolve();
  // Without room, the browser accepts a value first and gives up at the end.
  transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error("The browser did not store this."));
});

let opening: Promise<IDBDatabase | null> | undefined;
/** null where the browser refuses. */
const open = (): Promise<IDBDatabase | null> => (opening ??= (async () => {
  try {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    const database = await answerOf(request);
    const forget = () => { opening = undefined; };
    // Another tab signs out. As long as this one holds on, nothing can be taken away.
    database.onversionchange = () => { database.close(); forget(); };
    database.onclose = forget;
    return database;
  } catch {
    if (import.meta.env.DEV) console.warn("storedMapOf(): the browser does not keep anything here, because site data is blocked. Values count until the page is closed.");
    return null;
  }
})());

const inMemory = new Map<string, Map<string, unknown>>();
const memoryOf = (name: string): Map<string, unknown> => {
  if (!inMemory.has(name)) inMemory.set(name, new Map());
  return inMemory.get(name)!;
};
/** Every key of one map. A list comes after every text. */
const allOf = (name: string): IDBKeyRange => IDBKeyRange.bound([name], [name, []]);

/**
 * Many values, or large ones such as pictures, that are still there after the browser was closed. Closest to a small Room table with a key
 * and a value. It takes what the browser can copy: plain objects, lists, dates, files, and blobs, but no functions or objects of a class.
 *
 *   export const drafts = storedMapOf<Draft>("drafts");
 *
 *   await drafts.set(post.id, { text, picture });
 *   const draft = await drafts.get(post.id);
 *
 * For a few settings, storedStateOf() is there at once and follows other tabs. Where the browser refuses, values count until the page is
 * closed. On a server there is never anything in it. What comes back may be from an older version of the app, so check it.
 */
export const storedMapOf = <T>(name: string): StoredMap<T> => {
  const reading = async <V>(read: (store: IDBObjectStore) => IDBRequest<V>, otherwise: (values: Map<string, unknown>) => V): Promise<V> => {
    const database = isBrowser ? await open() : null;
    return database ? answerOf(read(database.transaction(STORE).objectStore(STORE))) : otherwise(memoryOf(name));
  };
  const writing = async (write: (store: IDBObjectStore) => void, otherwise: (values: Map<string, unknown>) => void): Promise<void> => {
    if (!isBrowser) return;
    const database = await open();
    if (!database) return otherwise(memoryOf(name));
    const transaction = database.transaction(STORE, "readwrite");
    const done = doneWith(transaction);
    try {
      write(transaction.objectStore(STORE));
    } catch (error) {
      // Something that cannot be copied. Without this, those before it would stay.
      done.catch(() => {});
      transaction.abort();
      throw error;
    }
    return done;
  };
  const keys = async (): Promise<string[]> =>
    (await reading<IDBValidKey[]>((store) => store.getAllKeys(allOf(name)), (values) => [...values.keys()].sort().map((key) => [name, key]))).map((key) => (key as string[])[1]);
  const setAll: StoredMap<T>["setAll"] = (given) => {
    const list = [...given];
    return writing((store) => { for (const [key, value] of list) store.put(value, [name, key]); }, (values) => { for (const [key, value] of list) values.set(key, value); });
  };
  return {
    keys, setAll,
    get: (key) => reading((store) => store.get([name, key]) as IDBRequest<T | undefined>, (values) => values.get(key) as T | undefined),
    set: (key, value) => setAll([[key, value]]),
    delete: (key) => writing((store) => void store.delete([name, key]), (values) => void values.delete(key)),
    entries: async () => {
      const database = isBrowser ? await open() : null;
      if (!database) return [...memoryOf(name)].sort(([a], [b]) => (a < b ? -1 : 1)) as [string, T][];
      // In one transaction, so both lists are of the same moment.
      const store = database.transaction(STORE).objectStore(STORE);
      const [names, values] = await Promise.all([answerOf(store.getAllKeys(allOf(name))), answerOf(store.getAll(allOf(name)))]);
      return names.map((key, i) => [(key as string[])[1], values[i] as T]);
    },
    clear: () => writing((store) => void store.delete(allOf(name)), (values) => values.clear()),
  };
};

/** Every map of this site, also of pages that are not open. */
export const clearMaps = async (): Promise<void> => {
  inMemory.clear();
  if (!isBrowser || typeof indexedDB === "undefined") return;
  (await opening?.catch(() => null))?.close();
  opening = undefined;
  try {
    await answerOf(indexedDB.deleteDatabase(DATABASE));
  } catch { /* Blocked, so there is nothing in it. */ }
};
