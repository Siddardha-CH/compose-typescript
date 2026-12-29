/** Something that middleware knows about a request, such as who is signed in. Made with requestValueOf(). */
export interface RequestValue<T> {
  readonly initial: () => T;
}

/** What was found out about one request. Another request has its own. */
export class RequestValues {
  private readonly values = new Map<RequestValue<any>, unknown>();

  readonly get = <T>(value: RequestValue<T>): T => {
    if (!this.values.has(value)) this.values.set(value, value.initial());
    return this.values.get(value) as T;
  };
  readonly set = <T>(value: RequestValue<T>, next: T): void => void this.values.set(value, next);
}

/** The number that scripts and styles inside this page need, or "" without a policy that asks for one. See contentSecurityPolicy(). */
export const ScriptNonce: RequestValue<string> = { initial: () => "" };
