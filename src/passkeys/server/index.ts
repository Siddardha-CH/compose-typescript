/** Checks passkeys in a server of your own. It imports nothing from the rest of the framework, so it runs without Vite. */
export { createPasskeys, PasskeyRefused, type PasskeyChecks, type PasskeyUser, type PasskeyVisitor, type StoredPasskey } from "./passkey-checks.ts";
