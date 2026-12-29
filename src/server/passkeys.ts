import { Refusal } from "../app/incoming.ts";
import { createPasskeys, PasskeyRefused, type PasskeyChecks, type PasskeyUser } from "../passkeys/server/passkey-checks.ts";
import { apiRoute, type ApiContext, type ApiRoute } from "./api-route.ts";
import { createSessions, type SessionStore } from "./sessions.ts";

export interface PasskeyOptions extends PasskeyChecks {
  /** For the few minutes between asking and answering. The one of the sessions will do. */
  store: SessionStore;
  /** Who is signed in, and so may add a passkey. */
  currentUser(context: ApiContext): PasskeyUser | null | Promise<PasskeyUser | null>;
  /** Somebody has proved who they are. Start a session here. */
  onSignIn(context: ApiContext, userId: string): void | Promise<void>;
}

/**
 * Signing in with a fingerprint, a face, or the code of the device, instead of a password. One file in src/api is all the server needs:
 *
 *   // src/api/passkeys.ts
 *   export default passkeyRoute({
 *     site: "Shop", store, find: passkeys.find, list: passkeys.ofUser, save: passkeys.add, setCounter: passkeys.setCounter,
 *     currentUser: ({ get }) => get(CurrentUser),
 *     onSignIn: (context, userId) => sessions.start(context, { userId }),
 *   });
 *
 * In the browser, addPasskey("/api/passkeys") and signInWithPasskey("/api/passkeys") from "compose-typescript/passkeys" talk to it. It works on
 * https and on localhost.
 */
// @__NO_SIDE_EFFECTS__
export const passkeyRoute = (options: PasskeyOptions): ApiRoute => {
  const passkeys = createPasskeys(options);
  const waiting = createSessions<string>({ store: options.store, maxAgeSeconds: 5 * 60, name: "passkey" });
  return apiRoute({
    post: async (context) => {
      const sent = await context.readBody();
      context.response.headers.set("Cache-Control", "no-store");
      try {
        return await passkeys.answer(sent, {
          origin: new URL(context.request.url).origin,
          user: await options.currentUser(context),
          keep: (question) => waiting.start(context, question),
          take: async () => {
            const question = await waiting.read(context);
            await waiting.end(context);
            return question;
          },
          onSignIn: (userId) => options.onSignIn(context, userId),
        });
      } catch (error) {
        if (error instanceof PasskeyRefused) throw new Refusal(403, error.message);
        throw error;
      }
    },
  }, { maxBytes: 20_000 });
};
