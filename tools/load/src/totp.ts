// The seeded admin's authenticator app, as their phone would run it: RFC 6238 over the setup key
// the instance gave at set-up, with the server's parameters (HMAC-SHA1, 6 digits, 30-second steps).
// The server takes a code of the step before or after its own, but never one of a step at or before
// the last it took, so the app hands out each step once, waiting for the next when it must.
import { createHmac } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const STEP_SECONDS = 30;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** The time step a moment is in. */
export function totpStep(now: number): number {
  return Math.floor(now / 1000 / STEP_SECONDS);
}

/** The bytes of a base32 setup key, in any case, with spaces and padding left out. */
export function base32Decode(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const character of text.replaceAll(/[\s=]/g, "").toUpperCase()) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index === -1) throw new Error("Not a base32 setup key");
    value = ((value << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** The code an authenticator app shows for a secret at a time step (RFC 4226 over the step). */
export function totpCode(secret: Uint8Array, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", secret).update(counter).digest();
  const offset = (mac.at(-1) ?? 0) & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
}

export class AuthenticatorApp {
  readonly #secret: Buffer;
  readonly #now: () => number;
  #lastUsedStep: number | null = null;

  constructor(setupKey: string, now: () => number = Date.now) {
    this.#secret = base32Decode(setupKey);
    this.#now = now;
  }

  /** Notes a step the server took another way, such as the code set-up confirmed the app with. */
  used(step: number): void {
    this.#lastUsedStep = Math.max(step, this.#lastUsedStep ?? step);
  }

  /** The code of the current step, or of a later one once the server takes it. */
  async nextCode(): Promise<{ readonly code: string; readonly step: number }> {
    const step = Math.max(
      totpStep(this.#now()),
      (this.#lastUsedStep ?? Number.NEGATIVE_INFINITY) + 1,
    );
    // The server takes one step past its own: wait until the step wanted is at most that.
    const usableFrom = (step - 1) * STEP_SECONDS * 1000;
    const wait = usableFrom - this.#now();
    if (wait > 0) await sleep(wait + 100);
    this.#lastUsedStep = step;
    return { code: totpCode(this.#secret, step), step };
  }

  /** After a refused code, as another run may have used its step: the code of the step after. */
  async codeAfterRefusal(): Promise<string> {
    const current = totpStep(this.#now());
    this.used(current + 1);
    return (await this.nextCode()).code;
  }
}

const apps = new Map<string, AuthenticatorApp>();

/** The one app for a setup key in this process, so no two sign-ins use the same step. */
export function authenticatorApp(setupKey: string): AuthenticatorApp {
  let app = apps.get(setupKey);
  if (app === undefined) {
    app = new AuthenticatorApp(setupKey);
    apps.set(setupKey, app);
  }
  return app;
}
