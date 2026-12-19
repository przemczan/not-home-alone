import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from "jose";
import type { CustomFetch } from "openid-client";
import type { Clock } from "../platform/clock.ts";

/** One call the fake fetch answered. */
export interface ProviderCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | undefined;
}

/**
 * A fetch that answers from `routes` by URL and records every call; nothing leaves the process. A
 * route the test didn't give answers 404.
 */
export function fakeProviderFetch(routes: Record<string, unknown>): {
  fetch: CustomFetch;
  calls: ProviderCall[];
} {
  const calls: ProviderCall[] = [];
  return {
    calls,
    fetch: async (url, options) => {
      calls.push({
        url,
        method: options.method,
        headers: Object.fromEntries(new Headers(options.headers).entries()),
        body:
          options.body instanceof URLSearchParams || typeof options.body === "string"
            ? options.body.toString()
            : undefined,
      });
      if (!(url in routes)) return new Response("Not found", { status: 404 });
      return Response.json(routes[url]);
    },
  };
}

/** A provider's signing key: its public JWK to publish, and ID tokens signed with it. */
export interface IdTokenSigner {
  readonly jwk: JWK;
  /** An ID token from now on the clock, valid for 10 minutes, of `claims`. */
  sign(claims: Record<string, unknown>): Promise<string>;
}

export async function idTokenSigner(clock: Clock): Promise<IdTokenSigner> {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  return { jwk, sign: (claims) => signed(privateKey, clock, claims) };
}

function signed(key: CryptoKey, clock: Clock, claims: Record<string, unknown>): Promise<string> {
  const now = Math.floor(clock.now().getTime() / 1000);
  return new SignJWT({ iat: now, exp: now + 600, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .sign(key);
}
