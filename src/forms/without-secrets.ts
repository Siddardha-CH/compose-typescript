import { segmentsOf } from "./form-path.ts";

/**
 * For places where anybody can read it, such as HTML and what the browser keeps: without the fields in `except`, those with "password" in
 * their name, and files, which would not fit there either.
 */
export const withoutSecrets = (values: unknown, initial: unknown, except: ReadonlySet<string>, path = ""): unknown => {
  if (path && (except.has(path) || /password/i.test(segmentsOf(path).at(-1)!))) return initial ?? (typeof values === "string" ? "" : null);
  if (values instanceof Blob) return null;
  if (typeof values === "number" && Number.isNaN(values)) return null;
  const inside = (name: string, value: unknown, like: unknown) => withoutSecrets(value, like, except, path ? `${path}.${name}` : name);
  if (Array.isArray(values)) return values.map((value, i) => inside(String(i), value, undefined));
  if (typeof values !== "object" || values === null) return values;
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, inside(name, value, (initial as Record<string, unknown> | undefined)?.[name])]));
};
