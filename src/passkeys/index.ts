/** Signing in with a fingerprint, a face, or the code of the device. The server needs passkeyRoute() from "compose-typescript/server". */
export { addPasskey, canUsePasskeys, PasskeyError, signInWithPasskey, type PasskeyProblem, type SignInOptions } from "./passkeys.ts";
