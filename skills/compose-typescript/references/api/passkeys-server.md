# compose-typescript/passkeys/server

## Functions, classes, and constants

```text
PasskeyRefused = class (message?: string, options?: ErrorOptions)
createPasskeys(options: PasskeyChecks): { answer: (sent: unknown, visitor: PasskeyVisitor) => Promise<unknown>; }
```

## Types

```text
type PasskeyChecks: site: string; domain?: string; find(id: string): StoredPasskey | null | Promise<StoredPasskey | null>; list(userId: string): StoredPasskey[] | Promise<StoredPasskey[]>; save(passkey: StoredPasskey): void | Promise<void>
type PasskeyChecks: setCounter(id: string, counter: number): void | Promise<void>
type PasskeyUser: id: string; name: string; displayName?: string
type PasskeyVisitor: origin: string; user: PasskeyUser | null; keep(question: string, maxAgeSeconds: number): void | Promise<void>; take(): string | null | Promise<string | null>; onSignIn(userId: string): void | Promise<void>
type StoredPasskey: id: string; userId: string; publicKey: string; algorithm: number; counter: number
```
