import { fromBase64Url, isSame, randomBytes, sha256, toBase64Url, type Bytes } from "./bytes.ts";

/** What to keep of a passkey. None of it is secret. */
export interface StoredPasskey {
  id: string;
  /** Who signs in with it. */
  userId: string;
  publicKey: string;
  /** -7 or -257, as in the COSE registry. */
  algorithm: number;
  /** Goes up with every use, on devices that count. */
  counter: number;
}
export interface PasskeyUser {
  /** Stays the same for good, and says nothing about the person: not an email address. */
  id: string;
  /** What they know themselves by, such as an email address. Shown when several passkeys are there. */
  name: string;
  displayName?: string;
}
export interface PasskeyChecks {
  /** The name of the site, which the device shows. */
  site: string;
  /** Default: the name of the host. "example.com" makes passkeys work on all of its subdomains, and cannot be changed later. */
  domain?: string;
  find(id: string): StoredPasskey | null | Promise<StoredPasskey | null>;
  /** Of one person, so that no device makes a second one. */
  list(userId: string): StoredPasskey[] | Promise<StoredPasskey[]>;
  save(passkey: StoredPasskey): void | Promise<void>;
  /** After every sign-in. */
  setCounter(id: string, counter: number): void | Promise<void>;
}
/** The visitor who asks. */
export interface PasskeyVisitor {
  /** What the address bar shows, such as "https://example.com". Behind a proxy, a server has to be told. */
  origin: string;
  /** Who is signed in, and so may add a passkey. */
  user: PasskeyUser | null;
  /**
   * Remember this text for this browser, for as long as said: on the server, under a random number that the browser gets in a cookie that
   * scripts cannot read. Not in the cookie itself, or an old answer could be used again.
   */
  keep(question: string, maxAgeSeconds: number): void | Promise<void>;
  /** Give it back once, and forget it. */
  take(): string | null | Promise<string | null>;
  /** This person has proved who they are. Start a session here. */
  onSignIn(userId: string): void | Promise<void>;
}
/** The answer is no, for a reason that is nobody's business. Answer with status 403. */
export class PasskeyRefused extends Error {}

const MINUTES = 5;
const ES256 = -7;
const RS256 = -257;
const ALGORITHMS = [ES256, RS256];
type Waiting = { challenge: string; for: "create" } & { userId: string } | { challenge: string; for: "get" };

const refuse: () => never = () => { throw new PasskeyRefused("This passkey could not be checked."); };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const bytesOf = (value: unknown): Bytes => fromBase64Url(value) ?? refuse();

/** Browsers sign in a format with lengths in it, and WebCrypto wants two numbers of 32 bytes. */
export const readEcSignature = (der: Bytes): Bytes | null => {
  const raw = new Uint8Array(64);
  if (der[0] !== 0x30 || der[1] !== der.length - 2) return null;
  let at = 2;
  for (const end of [32, 64]) {
    if (der[at] !== 0x02) return null;
    const length = der[at + 1];
    const number = der.subarray(at + 2, at + 2 + length);
    if (number.length !== length || length === 0) return null;
    const digits = number.subarray(number.findIndex((byte) => byte !== 0) === -1 ? length : number.findIndex((byte) => byte !== 0));
    if (digits.length > 32) return null;
    raw.set(digits, end - digits.length);
    at += 2 + length;
  }
  return at === der.length ? raw : null;
};

const importKey = (publicKey: Bytes, algorithm: number): Promise<CryptoKey> => crypto.subtle.importKey(
  "spki", publicKey, algorithm === ES256 ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
);
const isSigned = async ({ publicKey, algorithm }: StoredPasskey, signature: Bytes, message: Bytes): Promise<boolean> => {
  const key = await importKey(bytesOf(publicKey), algorithm);
  if (algorithm !== ES256) return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, message);
  const raw = readEcSignature(signature);
  return raw !== null && crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, raw, message);
};

/** What the device says about itself: which site it was asked by, whether the person was there, and how often it was used. */
const readDevice = async (data: Bytes, domain: string): Promise<{ counter: number }> => {
  if (data.length < 37 || !isSame(data.subarray(0, 32), await sha256(new TextEncoder().encode(domain)))) refuse();
  const [WAS_THERE, WAS_RECOGNIZED] = [1, 4];
  // A fingerprint, a face, or the code of the device. Having the device alone is not enough.
  if (!(data[32] & WAS_THERE) || !(data[32] & WAS_RECOGNIZED)) refuse();
  return { counter: new DataView(data.buffer, data.byteOffset).getUint32(33) };
};
/** What the browser says: which page asked, and what for. */
const checkClient = (data: Bytes, kind: "create" | "get", challenge: string, origin: string): void => {
  let said: unknown;
  try {
    said = JSON.parse(new TextDecoder().decode(data));
  } catch {
    refuse();
  }
  if (!isRecord(said) || said.type !== `webauthn.${kind}` || said.challenge !== challenge || said.origin !== origin || said.crossOrigin === true) refuse();
};

/**
 * What a server of your own needs for passkeys. With src/server.ts, passkeyRoute() does all of this. One address takes everything that
 * addPasskey() and signInWithPasskey() send:
 *
 *   const passkeys = createPasskeys({ site: "Shop", find, list, save, setCounter });
 *
 *   // POST /api/passkeys
 *   return Response.json(await passkeys.answer(await request.json(), { origin, user, keep, take, onSignIn }));
 *
 * It needs nothing but WebCrypto. The package is TypeScript: Bun reads it as it is, and for Node it has to be part of a bundle.
 */
// @__NO_SIDE_EFFECTS__
export const createPasskeys = (options: PasskeyChecks) => {
  const domainOf = ({ origin }: PasskeyVisitor) => options.domain ?? new URL(origin).hostname;
  const newChallenge = () => toBase64Url(randomBytes(32));
  /** Every question can be answered once. */
  const takeWaiting = async <K extends Waiting["for"]>(visitor: PasskeyVisitor, kind: K): Promise<Extract<Waiting, { for: K }>> => {
    const text = await visitor.take();
    const question = text === null ? null : (JSON.parse(text) as Waiting);
    if (question?.for !== kind) throw new PasskeyRefused("This took too long. Please try again.");
    return question as Extract<Waiting, { for: K }>;
  };
  const keep = (visitor: PasskeyVisitor, question: Waiting) => visitor.keep(JSON.stringify(question), MINUTES * 60);

  const steps: Record<string, (visitor: PasskeyVisitor, sent: Record<string, unknown>) => Promise<unknown>> = {
    async "add-options"(visitor) {
      const user = visitor.user ?? refuse();
      const challenge = newChallenge();
      await keep(visitor, { challenge, for: "create", userId: user.id });
      return {
        challenge, rp: { id: domainOf(visitor), name: options.site },
        user: { id: toBase64Url(new TextEncoder().encode(user.id)), name: user.name, displayName: user.displayName ?? user.name },
        pubKeyCredParams: ALGORITHMS.map((alg) => ({ type: "public-key", alg })), timeout: MINUTES * 60_000, attestation: "none",
        excludeCredentials: (await options.list(user.id)).map(({ id }) => ({ type: "public-key", id })),
        authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
      };
    },
    async add(visitor, sent) {
      const { challenge, userId } = await takeWaiting(visitor, "create");
      // Somebody else may have signed in here since.
      if (visitor.user?.id !== userId) refuse();
      const [id, device, publicKey] = [bytesOf(sent.id), bytesOf(sent.authenticatorData), bytesOf(sent.publicKey)];
      checkClient(bytesOf(sent.clientDataJSON), "create", challenge, visitor.origin);
      const { counter } = await readDevice(device, domainOf(visitor));
      // Behind the 37 bytes are 16 about the model, the length of the id, and the id.
      const idLength = device.length >= 55 ? (device[53] << 8) | device[54] : 0;
      const algorithm = sent.algorithm as number;
      if (!ALGORITHMS.includes(algorithm) || !idLength || !isSame(device.subarray(55, 55 + idLength), id)) refuse();
      await importKey(publicKey, algorithm).catch(refuse);
      const passkey: StoredPasskey = { id: toBase64Url(id), userId, publicKey: toBase64Url(publicKey), algorithm, counter };
      if (await options.find(passkey.id)) refuse();
      await options.save(passkey);
      return { id: passkey.id };
    },
    async "sign-in-options"(visitor) {
      const challenge = newChallenge();
      await keep(visitor, { challenge, for: "get" });
      return { challenge, rpId: domainOf(visitor), userVerification: "required", timeout: MINUTES * 60_000 };
    },
    async "sign-in"(visitor, sent) {
      const { challenge } = await takeWaiting(visitor, "get");
      const [id, client, device, signature] = [bytesOf(sent.id), bytesOf(sent.clientDataJSON), bytesOf(sent.authenticatorData), bytesOf(sent.signature)];
      const passkey = (await options.find(toBase64Url(id))) ?? refuse();
      checkClient(client, "get", challenge, visitor.origin);
      const { counter } = await readDevice(device, domainOf(visitor));
      if (sent.userHandle && new TextDecoder().decode(bytesOf(sent.userHandle)) !== passkey.userId) refuse();
      const message = new Uint8Array(device.length + 32);
      message.set(device);
      message.set(await sha256(client), device.length);
      if (!(await isSigned(passkey, signature, message))) refuse();
      // Two devices with the same key would both count, and one of them is a copy. Most passkeys always say 0.
      if ((counter || passkey.counter) && counter <= passkey.counter) refuse();
      await options.setCounter(passkey.id, counter);
      await visitor.onSignIn(passkey.userId);
      return {};
    },
  };

  return {
    /** What to send back, as JSON. Throws PasskeyRefused. `sent` is the body as it came. */
    answer: async (sent: unknown, visitor: PasskeyVisitor): Promise<unknown> => {
      if (!isRecord(sent) || typeof sent.step !== "string" || !Object.hasOwn(steps, sent.step)) refuse();
      const given = sent as Record<string, unknown>;
      return steps[given.step as string](visitor, given);
    },
  };
};
