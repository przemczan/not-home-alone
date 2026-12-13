import { createHmac } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

// An authenticator app, as a member's phone runs it: RFC 6238 over the setup key the page shows,
// with the parameters the server uses (HMAC-SHA1, 6 digits, 30-second steps). The server takes a
// code of the step before or after its own, but never one of a step at or before the last it took,
// so a test that signs the same member in again uses a later step, waiting for it when it must.

const STEP_SECONDS = 30;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** The time step a moment is in. */
export function totpStep(now: number = Date.now()): number {
  return Math.floor(now / 1000 / STEP_SECONDS);
}

/** The code an authenticator app shows for a setup key at a time step. */
export function totpCode(setupKey: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(setupKey)).update(counter).digest();
  const offset = (mac.at(-1) ?? 0) & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
}

/**
 * A code the server takes after the step it last took: of the current step, or of the next one
 * (within its window), else of the step after that once it comes, up to 30 seconds later. Answers
 * the code and its step, which the caller keeps as the last one used.
 */
export async function nextTotpCode(
  setupKey: string,
  lastUsedStep: number | null,
): Promise<{ readonly code: string; readonly step: number }> {
  const step = Math.max(totpStep(), (lastUsedStep ?? Number.NEGATIVE_INFINITY) + 1);
  // The server takes the step after its own: wait until the wanted step is at most that.
  const usableFrom = (step - 1) * STEP_SECONDS * 1000;
  if (Date.now() < usableFrom) await sleep(usableFrom - Date.now() + 100);
  return { code: totpCode(setupKey, step), step };
}

/** A code the server takes now with no wait, or null when the next one is still to come. */
export function totpCodeWithoutWaiting(
  setupKey: string,
  lastUsedStep: number | null,
): { readonly code: string; readonly step: number } | null {
  const current = totpStep();
  const step = Math.max(current, (lastUsedStep ?? Number.NEGATIVE_INFINITY) + 1);
  return step > current + 1 ? null : { code: totpCode(setupKey, step), step };
}

/** The bytes of a base32 setup key, in any case, with spaces and padding left out. */
function base32Decode(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const character of text.replaceAll(/[\s=]/g, "").toUpperCase()) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index === -1) throw new Error(`Not a base32 setup key: ${text}`);
    value = ((value << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}
