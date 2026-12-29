import type { SnapshotStateList } from "./state-list.ts";
import type { Source } from "./state.ts";

interface Internals {
  items: unknown[];
  source: Source;
}
/**
 * From the proxy the user holds to its plain array. In a file of its own: every page asks whether a value is such a list, and
 * only some have one.
 */
export const internals = new WeakMap<object, Internals>();

/** For tools: the array behind a list, and what tells its readers. */
export const internalsOf = (list: object): { readonly items: readonly unknown[]; readonly source: Source } | undefined => internals.get(list);

export const isStateList = (value: unknown): value is SnapshotStateList<unknown> =>
  typeof value === "object" && value !== null && internals.has(value);
