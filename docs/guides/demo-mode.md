# Run a demo server for app review

Demo mode lets an app store's reviewers sign in to NotHomeAlone with a
username and password and nothing else. It is for Google Play's **App access**
form: reviewers can't enter an authenticator code, use a passkey or read an
email code.

> **Warning:** a demo server must never hold real family data. Run it as a
> separate server from your family's real one, and keep the real one private.
> In demo mode no admin needs a second factor, and the server is open to the
> internet.

## Turn it on

**Script install:** add the line `DEMO_MODE=true` to
`/etc/nothomealone/config.env`, then restart:

```sh
sudo systemctl restart nothomealone
```

**Compose:** add `DEMO_MODE=true` to `.env` next to `compose.yaml`, then run
`docker compose up -d`.

Like any instance, the demo server needs a public https address: see
[reach-it-with-a-domain-caddy.md](reach-it-with-a-domain-caddy.md). The Android
app accepts only https addresses.

## First run

1. Open the set-up link the installer printed. It asks for your account and
   your family, with no second step.
2. In **Members**, add the reviewer as a **Parent**, by invitation or directly.
   Open their set-up link yourself and set a strong password. Make them an
   admin only if the review needs the admin screens.
3. Add any data the reviewer should see by hand. Demo mode adds no sample data
   and never resets.

## What it changes, and what stays

Changed: no admin needs a second factor, the first admin's set-up link skips
it, every page shows a demo banner, and the server logs a warning at start. An
admin may still add a second factor in Account › Sign-in methods, and is then
asked for it at sign-in.

Unchanged: sign-in limits and lockouts (a reviewer with the right password
never meets them), https and secure cookies, email confirmation, joining by
invitation only, and optional passkeys. The server must run a release whose
API version the submitted app speaks, or the app asks the reviewer to update.
The reasons are in [accounts 0028](../accounts-and-access/decisions/0028-demo-mode.md).

## Check it is on

- Every page, signed out too, shows the banner "Demo: this server is for
  trying out the app. Don't keep real family data here."
- This shows `"demoMode":true`:

  ```sh
  curl https://<address>/api/v1/instance
  ```

## Turn it off

Remove the line, then restart (`sudo systemctl restart nothomealone`, or
`docker compose up -d`). Admins without a second factor then act as Parents
until they add one.

## More

- [releasing the Android app](../mobile-app/releasing.md#play-console-app-access):
  what to put in Play's App access form.
