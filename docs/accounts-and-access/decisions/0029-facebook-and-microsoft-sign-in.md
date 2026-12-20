# 0029: Facebook and Microsoft as SSO providers

An admin can set up Facebook and Microsoft next to Google, GitHub and generic
OIDC. A Microsoft provider says which Microsoft accounts may sign in. Each
provider kind is its own adapter behind the SSO protocol port.

- **Status:** agreed, 2026-12-19, in [Sign in with Facebook and Microsoft](/tasks/be8bcd45-7700-4ba8-a484-f7eaefb98317). Extends [0002](0002-sso-providers.md) and [0027](0027-confirmed-email.md).

## Context

Many family members have a Facebook or Microsoft account but no Google one,
and setting either up as a generic OIDC provider doesn't work: Facebook Login
is plain OAuth 2, and Microsoft's endpoint for every tenant names its issuer
as a template, `https://login.microsoftonline.com/{tenantid}/v2.0`, that no
token carries as it is. Both providers' subjects are scoped to the app
registration: another client ID gives the same person another subject.

## Decision

- **Kinds:** `facebook` and `microsoft` join `google`, `github` and `oidc`,
  any number of each, set up in **Settings › Sign-in** with a name, client ID,
  write-only client secret and an enabled switch, as in 0002.
- **Facebook:** OAuth 2 on fixed endpoints with the Graph API version pinned
  in one constant (`v24.0`): the dialog at `www.facebook.com`, the code and
  PKCE exchange at `graph.facebook.com` with the secret in the request body,
  then `/me?fields=id,name,email` with an `appsecret_proof`. The scopes are
  `public_profile email`. The issuer is fixed, `https://www.facebook.com`, and
  the subject is the app-scoped user id.
- **Microsoft's accounts:** the admin picks which accounts may sign in, and
  the choice sets the provider's issuer, the only thing stored (no column of
  its own, so no migration of existing data):
  - **Personal accounts** (the default): the `consumers` endpoints; the
    issuer is fixed,
    `https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0`.
  - **Personal and work or school**: the `common` endpoints; the issuer is
    the template `https://login.microsoftonline.com/{tenantid}/v2.0`.
  - **One organisation**: the organisation's Directory (tenant) ID, a GUID;
    its endpoints and fixed issuer are that tenant's.
- **Microsoft's issuer check:** with the template, a token is accepted only
  when its `iss` equals the template with the token's own `tid` filled in.
  An issuer is never accepted just because it has the template's shape. The
  link stores the token's real issuer, and sign-in still matches on
  (issuer, subject) only. openid-client's Microsoft discovery makes this check
  during the exchange, and the adapter makes it again on the claims.
- **No overlapping Microsoft providers:** a family's providers never vouch for
  the same issuer (0002), so a link belongs to the one provider that can sign
  it in, and disabling that provider stops it. The template covers every
  tenant, so a Personal and work or school provider can't be set up beside
  another Microsoft provider in the family. Personal accounts and any number
  of One organisation providers may sit side by side.
- **Email ([0027](0027-confirmed-email.md)):** a Facebook email never counts
  as confirmed. A Microsoft email counts as confirmed only for a personal
  account (`tid` is the consumers tenant) or when the token's `xms_edov`
  claim is true, an optional claim the admin adds in the app registration;
  otherwise the member confirms it the usual way. Google's counts by its
  `email_verified` claim, which Google always sends, as any OIDC provider's.
- **Client ID locked:** while sign-ins are linked, a Facebook or Microsoft
  provider's client ID can't change (`sso-client-id-locked`), as its issuer
  can't (`sso-issuer-locked`), and so neither can a Microsoft provider's
  choice of accounts. Google, GitHub and generic providers keep a changeable
  client ID. Apple locks its Team ID instead
  ([0030](0030-apple-sign-in.md)).
- **One adapter per provider:** behind the `SsoProtocol` port, a shared OIDC
  adapter (Google and generic OIDC), and GitHub, Facebook and Microsoft
  adapters, picked by kind. Each adapter says whether it uses an ID token
  (so a flow sends a nonce) and counts its own email as confirmed or not, so
  the shared OIDC code and the application layer have no kind-specific
  branches.
- **Android:** the generated client reads a provider kind as a plain string
  ([mobile 0004](../../mobile-app/decisions/0004-generated-api-client.md)),
  and the app shows a kind it doesn't know as a generic provider. Releases
  installed before this one can't read the new kinds: their Sign-in methods
  screen fails once an admin enables one, until the app is updated. Signing in
  itself still works, in the browser tab.

## Reasons

- Facebook and Microsoft are the accounts most members have besides Google.
- Deriving Microsoft's choice from the issuer keeps one source of truth, which
  links already depend on.
- Filling the template with the token's own `tid` is what Microsoft
  documents; accepting any issuer of its shape would let one tenant's token
  pass as another's.
- `xms_edov` is the only claim that says a work or school account's email was
  verified; without it, a tenant's admin can set any email.
- Locking the client ID prevents an admin from silently orphaning every
  linked sign-in.
- Separate adapters keep each provider's quirks in one place and make adding
  Apple a new adapter, not new branches ([0030](0030-apple-sign-in.md)).

## Alternatives rejected

- **Microsoft as a generic OIDC provider:** only single-tenant works, and an
  admin would need to know the tenant issuer.
- **Accepting any `https://login.microsoftonline.com/<guid>/v2.0` issuer for
  the template:** a token signed for one tenant could claim another's issuer.
- **Trusting Microsoft's `email` claim:** it isn't verified for work or school
  accounts.
- **Keeping old Android releases working with the new kinds:** they can't be
  changed; the generic reading from now on is what makes later kinds safe.
