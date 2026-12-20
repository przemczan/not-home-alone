# 0030: Sign in with Apple

An admin can set up Apple next to the other SSO providers. The server signs
Apple's client secret itself from the admin's private key, and takes Apple's
answer, which Apple posts from its own site, through a narrow bounce.

- **Status:** agreed, 2026-12-19, with the CTO, in [Sign in with Apple](/tasks/65faeed5-713f-44d1-9e0b-019aa660278f). Extends [0002](0002-sso-providers.md), [0027](0027-confirmed-email.md) and [0029](0029-facebook-and-microsoft-sign-in.md).

## Context

Members with an iPhone often have an Apple ID and nothing else. Sign in with
Apple is OpenID Connect with three quirks a generic provider can't handle:

- Its client secret isn't a fixed string but a JWT, signed with ES256 by a
  private key from the Apple developer account, valid for at most six months.
- It sends the member's name and email only when asked with
  `response_mode=form_post`: its page then posts the answer to the redirect
  URI, a cross-site POST that a SameSite=Lax cookie doesn't come along with.
  It sends the name only on the first sign-in.
- A member's subject is scoped to the developer team, not to the Services ID:
  every Services ID of the same team gives the same person the same subject.

Apple refuses `localhost` and `http://` redirect URIs.

## Decision

- **Kind:** `apple` joins the other kinds. Its issuer is fixed,
  `https://appleid.apple.com`, so a family has at most one Apple provider
  (one provider per issuer, 0002).
- **Set-up:** in **Settings › Sign-in**, the admin gives the Services ID (the
  client ID), the Team ID, the Key ID and the key's private key, the whole
  `.p8` file. The private key is write-only and sealed like a client secret,
  in the same column. Team ID and Key ID are 10 letters and digits; the key
  must be a P-256 EC key, checked when it is given. A new Key ID needs its new
  private key.
- **Client secret:** the server signs a fresh one for every token request:
  ES256, `kid` the Key ID, `iss` the Team ID, `sub` the Services ID, `aud`
  Apple's issuer, valid for five minutes. Nothing long-lived is stored but
  the private key.
- **Team ID locked:** while sign-ins are linked, the Team ID can't change
  (`sso-team-id-locked`): another team gives every member another subject.
  The Services ID may change, as its subjects don't depend on it, so the
  client ID lock of 0029 doesn't apply to Apple.
- **One adapter:** an Apple adapter behind the `SsoProtocol` port, with
  Apple's fixed endpoints, scope `openid email name`, `response_mode=form_post`,
  PKCE S256, state and nonce, and the ID token checked as any other. The
  shared OIDC code has no Apple branches; it only takes extra authorization
  parameters from an adapter.
- **The form-post bounce:** Apple's POST lands on its own route,
  `POST /api/v1/sso/<provider id>/callback`, the only route the request-origin
  check lets through from another site. It reads no cookie and signs no one
  in: it finds the open, unused flow whose state the answer names, keeps the
  answer sealed with the flow once, with the SHA-256 of a fresh one-time
  reference, and redirects (303) to the usual `GET` callback with
  `?posted=<reference>`. That top-level GET carries the flow's
  `__Host-nha_sso` cookie, still SameSite=Lax, and finishes the flow as any
  other after checking the reference. A post naming no open flow, or a second
  post for the same flow, gets the redirect with no reference, which fails as
  an expired flow.
- **Email ([0027](0027-confirmed-email.md)):** Apple's email counts as
  confirmed when `email_verified` is true, or when it is a private-relay
  address (`is_private_email`). Apple sends both as booleans or as the
  strings `"true"` and `"false"`; both forms are read.
- **Name:** Apple posts the member's name in the `user` field on the first
  sign-in only. The adapter puts it on the identity for that callback. No
  provider's name is stored today: joining takes the display name from the
  join form, so the name isn't kept anywhere else.
- **Testing:** Apple refuses `localhost`, so end-to-end tests run against a
  mock Apple, which the development-only `APPLE_SIGN_IN_ORIGIN` points the
  adapter at. The mock posts its answer the way Apple does and checks the
  signed client secret. A route test covers the cross-site POST with no
  cookie and a foreign `Origin`.
- **Android:** the app reads `apple` as a known kind and shows no logo on
  tiles, as for the other kinds. Releases installed before this one read it as
  0029 says of new kinds.

## Reasons

- Signing the client secret on the server means the admin never renews it;
  a stored secret would stop working within six months.
- `form_post` is the only way Apple sends the email and name, and the email is
  what lets a member confirm their account email without a link.
- Relaxing the flow cookie to SameSite=None would let any site start a POST
  that carries it. The bounce keeps the cookie Lax and lets through only one
  route, which can't act as anyone: it stores what was posted for a flow that
  is already open, once, and the browser must still come back with the cookie.
- Apple says a private-relay address forwards to the member's verified Apple
  ID email, so it can be trusted as confirmed.
- Locking the Team ID rather than the Services ID follows what Apple's
  subjects actually depend on.

## Alternatives rejected

- **The admin pastes a client-secret JWT:** it expires within six months and
  sign-in silently breaks.
- **Apple as a generic OIDC provider:** a generic provider has a fixed client
  secret and answers in the query, without the email and name.
- **A SameSite=None flow cookie:** widens what every cross-site request
  carries, for every provider.
- **Asking without `form_post`:** Apple then sends no email, so every link
  would have none.
- **Storing Apple's name for later:** nothing reads it; the join form already
  asks for the display name.

## Not tried against real Apple

The flow is tested against the mock only. Whether Apple accepts the PKCE
parameters, how it posts `user`, and which form of `email_verified` it sends
are taken from its documentation and must be checked once on an instance with
a public https domain.
