import type {
  SsoAuthorizationRequest,
  SsoCallback,
  SsoEndpoint,
  SsoIdentity,
} from "../../ports/sso-protocol.ts";

/** One kind of provider's protocol, which `SsoProtocolByKind` picks by the provider's kind. */
export interface SsoAdapter {
  /** Whether it answers an ID token, so a flow sends a nonce for it to hold. */
  readonly usesIdToken: boolean;
  authorizationUrl(provider: SsoEndpoint, request: SsoAuthorizationRequest): Promise<URL>;
  /** Exchanges the code and checks what comes back; throws `SsoExchangeFailedError`. */
  exchange(provider: SsoEndpoint, callback: SsoCallback): Promise<SsoIdentity>;
}
