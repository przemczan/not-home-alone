import type {
  HostResolver,
  ResolvedAddress,
} from "../platform/outgoing-requests/public-address.ts";

/** A public address, which any host resolves to unless a test says otherwise. */
export const PUBLIC_TEST_ADDRESS: ResolvedAddress = { address: "93.184.215.14", family: 4 };

/**
 * A {@link HostResolver} that reaches no DNS server: every host resolves to
 * {@link PUBLIC_TEST_ADDRESS} unless a test sets its addresses, and an unknown one may be set to
 * fail.
 */
export class FakeHostResolver implements HostResolver {
  readonly #answers = new Map<string, readonly ResolvedAddress[] | Error>();
  /** Every host name looked up, in order. */
  readonly lookedUp: string[] = [];

  /** Resolves every later lookup of `hostname` to `addresses`, or rejects with an error. */
  answer(hostname: string, addresses: readonly ResolvedAddress[] | Error): void {
    this.#answers.set(hostname, addresses);
  }

  resolve(hostname: string): Promise<readonly ResolvedAddress[]> {
    this.lookedUp.push(hostname);
    const answer = this.#answers.get(hostname) ?? [PUBLIC_TEST_ADDRESS];
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  }
}
