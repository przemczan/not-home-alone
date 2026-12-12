# not-unreachable: sign-in providers, sign-in paths and security measures

How not-unreachable signs people in, step by step, and the rules around it, each
marked carry over, adapt or needs a decision for a family. Facts only, read on
2026-12-12; the choices are for "Grilling: roles, permissions and account options".

## How to read this

- Every source path is in not-unreachable's repository (`main`, commit
  `cfaf7b9`). `domain.md` is `docs/design/domain.md`, `threat-model.md` is
  `docs/design/threat-model.md` (T1 to T17 are its sections), `contracts/` is
  `packages/contracts/src/`.
- not-unreachable has two roles: one **admin** and any number of **users**
  (`domain.md`, Glossary). Here, "user" means not-unreachable's user; a
  NotHomeAlone person is a **member**.
- The family's view weighs four cases: children without an email address,
  shared family devices, parents managing children's accounts, and a mobile app
  signing in to the API.
- **Carry over**: take it as it is. **Adapt**: keep the idea, change the detail.
  **Needs a decision**: the family cases pull it different ways.
- Account options and admin actions are in
  [not-unreachable-account-options.md](not-unreachable-account-options.md).

## Sign-in providers

- **Password (admin only).** Username or email plus password, at least 12
  characters, checked against a bundled breached-password list, hashed with
  argon2id. A password proves only the admin's account: any other account is
  refused. Sources: `threat-model.md` T1; `contracts/session.ts`
  (`signInRequestSchema`). **Needs a decision:** a child without email, or with
  no Google account, has no way in unless members may have a password too.
- **Google.** An SSO provider with its issuer fixed to
  `https://accounts.google.com`, scopes `openid email profile`. Sources:
  `domain.md` Glossary, "SSO provider"; `contracts/sso.ts` (`fixedIssuers`);
  `apps/server/src/modules/sso/protocol.ts` (`scopesOf`). **Carry over:** most
  parents have a Google account; Google's own child accounts (Family Link)
  could use it too.
- **GitHub.** OAuth 2, not OIDC; the constant issuer `https://github.com` and the
  numeric user id as the subject; scopes `read:user user:email`. Sources:
  `contracts/sso.ts`; `protocol.ts` (`scopesOf`); `threat-model.md` T9.
  **Needs a decision:** a developer's provider that few family members have;
  keeping it costs little, but it adds a choice on the sign-in page.
- **Generic OpenID Connect.** Any `https://` issuer, checked by discovery when
  saved, with no query or fragment. Sources: `domain.md` Glossary;
  `contracts/sso.ts` (`ssoIssuerSchema`). **Carry over:** lets a family use its
  own identity server (Authentik, Keycloak), where a parent can make child
  accounts without an email.
- **Passkey, passwordless (admin only).** A WebAuthn credential signs in on its
  own, with user verification, and counts as both steps. Sources: `domain.md`
  Glossary, "Passkey"; `threat-model.md` T10. **Needs a decision:** a good fit for
  children and shared tablets (a fingerprint or PIN, no email), but today only
  the admin can have one.
- **How providers are set up.** The admin adds each on **Settings → Sign-in
  providers**: name, client ID, write-only client secret (encrypted at rest),
  enabled switch; the page lists the steps at the provider and the redirect URI
  to register, `PUBLIC_ORIGIN/api/v1/sso/<providerId>/callback`. Issuers are
  unique. A provider with linked sign-ins can only be disabled, never removed,
  and its issuer can't change. Sources: `domain.md` Glossary; `docs/install.md`,
  "The first admin"; `threat-model.md` T9; `contracts/sso.ts` (admin routes,
  each needing a recent sign-in). **Carry over:** a one-off task for the parent
  who installs the hub.
- **No public sign-up, no email codes, no password reset for users.** Sources:
  `threat-model.md` T1, T10. **Carry over:** a family hub is closed to outsiders.

## Sign-in paths

- **First admin.** The installer prints a one-time link `/setup#<token>`
  (1 hour, single use; `not-unreachable setup-link` prints a new one). The admin
  picks username, email, display name and password, then must enrol a second
  factor (authenticator app or passkey) and save 10 recovery codes before the
  session is active. Every page redirects to `/setup` until an admin exists.
  Sources: `docs/install.md`, "The first admin"; `threat-model.md` T1, T10.
  **Carry over:** the parent who installs the hub becomes its first admin.
- **Admin, password.** `POST /api/v1/sign-in` → session `pending second factor`
  (5 minutes, reaches only the second-factor routes, sign-out and
  `GET /api/v1/session`) → authenticator code, passkey or recovery code →
  new session token, `active`, with a recent sign-in → the SPA routes to
  `/admin/dashboard`. Sources: `domain.md` Glossary, "Session"; "The two
  interfaces after one login"; `threat-model.md` T2, T10. **Carry over:** an
  admin parent can see every member's data, so a second factor is worth it.
- **User, SSO.** The sign-in page lists enabled providers
  (`GET /api/v1/sso/providers`) → **Continue with <provider>** calls
  `POST /api/v1/sso/:id/start`, which sets the `__Host-nu_sso` cookie and answers
  the provider's URL → the provider signs the person in → it sends the browser to
  `GET /api/v1/sso/:id/callback`, which checks `state`, PKCE (S256), `nonce` and
  the ID token → the (issuer, subject) pair must match a linked sign-in →
  a complete session with a recent sign-in → 303 into the app. The admin
  can sign in this way too, but then always goes on to the second factor. An
  unknown identity, a disabled provider and a disabled account all get the
  same 303 to `/sign-in?error=sign-in-failed`. Sources: `contracts/sso.ts`
  (`startSsoSignInRoute`, `ssoCallbackRoute`); `threat-model.md` T9.
  **Adapt:** works in a browser; a mobile app needs the same flow through the
  system browser and a way to get a session back into the app (see below).
- **Invitation.** The only way a user account comes into being; covered in the
  account-options note.
- **Re-link link.** A user who lost their provider account signs in once through
  a new one; covered in the account-options note.
- **Admin who lost everything.** No web path: `sudo not-unreachable reset-admin`
  on the host resets the password, the second factors or both. Sources:
  `threat-model.md` T10, "Lost all factors". **Adapt:** with more than one
  parent as admin, another admin could do it from the web.

## Security measures

- **Sessions** are server-side: a 32-byte random token, only its SHA-256 in the
  database. A new token at sign-in, at the second factor, at a password change
  and when a recent sign-in is renewed. Source: `threat-model.md` T2.
  **Carry over.**
- **Session cookie** `__Host-nu_session`: `Secure; HttpOnly; SameSite=Strict;
  Path=/`, no `Domain`, no `Max-Age`. Source: `threat-model.md` T2.
  **Adapt:** right for the web; a mobile app can't share a browser cookie and
  needs its own token, which not-unreachable doesn't have: the session token is
  read only from the `Cookie` header
  (`apps/server/src/modules/sessions/cookie.ts`, `readSessionToken`).
- **Session lifetime:** idle 30 minutes for the admin, 2 hours for a user;
  absolute 12 hours for the admin, 7 days for a user; set on the admin's
  Security tab (idle 5–1440 minutes, absolute 1–720 hours). Sources:
  `threat-model.md` T2; `contracts/security-settings.ts`. **Needs a decision:**
  a fridge tablet or a phone app wants to stay signed in for weeks; a shared
  laptop wants short sessions.
- **Recent sign-in** (10 minutes) guards changing the email or password, second
  factors, recovery codes, linking and unlinking, and the admin's sensitive
  changes; renewed by `POST /api/v1/session/confirm`. Source: `threat-model.md`
  T2. **Carry over.**
- **CSRF:** the Strict cookie; every non-`GET` request needs `Origin` equal to
  `PUBLIC_ORIGIN` (or `Sec-Fetch-Site: same-origin`) and the header
  `X-NU-Request: 1`; no CORS. SSO callbacks use `state` and PKCE, bound to the
  `__Host-nu_sso` cookie (`SameSite=Lax`, 10 minutes, single use). Source:
  `threat-model.md` T3. **Adapt:** the origin check refuses a native app's
  requests, which send no browser `Origin`; a token-based API path needs its
  own rule.
- **Rate limits:** 600 requests a minute per IP overall; sign-in 10 a minute and
  50 an hour per IP (SSO starts and callbacks count too); after 5 failures a
  delay from 1 s doubling to 60 s; 20 failures in an hour lock the account for
  15 minutes, never for good; second factor 5 per 15 minutes per session and
  10 an hour per account; invitation and re-link pages 20 a minute per IP.
  Sources: `threat-model.md` T11; `contracts/security-settings.ts`
  (`signInLimitsSchema`). **Adapt:** a household shares one IP behind its
  router, so per-IP limits must allow several members signing in at once.
- **Enumeration-safe answers:** unknown, wrong-password, disabled and
  no-password accounts get the same 401 with similar timing; invalid links get
  one identical 404. Source: `threat-model.md` T1. **Carry over.**
- **No linking by email:** a sign-in matches only on (issuer, subject); the
  provider's email is for display. Source: `threat-model.md` T9. **Carry over:**
  it also suits children, whose provider email may be a parent's.
- **Users' MFA:** users rely on their provider's MFA; the app doesn't check it
  (`acr`, `amr`). Sources: `threat-model.md` T9, residual risk R-A1;
  `docs/security/review.md` (V6.3.3). **Carry over:** a member reaches only what
  their role allows, as a user reaches only their home.
