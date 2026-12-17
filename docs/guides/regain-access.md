# Regain access as an admin

When an admin can't sign in, such as after losing their phone with its
passkey or authenticator app, or when their sign-in provider no longer works,
and no other admin can help, a command on the server lets them back in. It
works for any admin, whether they signed in with a password, a passkey or a
sign-in provider.

A member who isn't an admin doesn't need it: an admin, or a Parent for a
Child, opens their page in **Members** in the app and gives them a new set-up
link or a one-time password.

## Run the command

**Script install**, on the server:

```sh
sudo nothomealone reset-admin <username>
```

**Compose**, in the folder of `compose.yaml`:

```sh
docker compose exec nothomealone nothomealone reset-admin <username>
```

The username is found in any case, so `Ola` and `ola` are the same. The
command prints a link. Open it within 1 hour, at the address members use.

## What it resets

In one step, the command:

- removes the admin's password;
- removes their second factors, which are their authenticator apps and
  passkeys, and their recovery codes;
- signs them out on every device;
- voids any older link of theirs that wasn't used;
- prints a one-time link, valid for 1 hour.

Linked sign-in providers stay linked. Every other admin gets an alert, and
the audit log records the reset as done by "server command".

The link asks for a new password, then a passkey or an authenticator app, and
shows 10 new recovery codes. Keep them somewhere safe. The admin is then
signed in, and signs in from now on with that password and second factor.

The command refuses an unknown username, a member who isn't an admin, and a
disabled admin. Another admin enables a disabled one first.

## Find the username

The username is the one typed at sign-in with a password. Any member can also
see it in the app: in **Members**, under each name, as `@username`. No server
command lists usernames. If the command answers "No member has the username",
check the spelling with another member.

## More

- [The `nothomealone` command](../../deploy/README.md#the-nothomealone-command)
  and [Resetting a locked-out admin](../../deploy/README.md#resetting-a-locked-out-admin).
- [Commands](../../deploy/container/README.md#commands) for Compose.
- [installation 0011](../installation/decisions/0011-admin-commands.md) and
  [accounts 0024](../accounts-and-access/decisions/0024-server-commands-in-audit-log.md).
