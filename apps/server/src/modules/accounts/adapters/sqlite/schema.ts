import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { Language } from "@nothomealone/translations";
import { families, files } from "../../../../platform/database/schema.ts";
import { memberColours, type CustomMemberColour } from "../../domain/profile.ts";

// Times are milliseconds since the epoch, read as a `Date`. Every index starts with `family_id`
// (docs/architecture/decisions/0010-family-key.md), except the UNIQUE ones: a username, an email
// and a token are unique across the instance, and found before anything else is known.

export const members = sqliteTable(
  "members",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** Lowercase `[a-z0-9._-]{3,32}`. */
    username: text("username").notNull().unique(),
    displayName: text("display_name").notNull(),
    role: text("role", { enum: ["parent", "child"] }).notNull(),
    isAdmin: integer("is_admin", { mode: "boolean" }).notNull(),
    /** An argon2id PHC string; null until the member sets a password. */
    passwordHash: text("password_hash"),
    /** Signed in with a one-time password, which the member must replace first. */
    passwordChangeRequired: integer("password_change_required", { mode: "boolean" })
      .notNull()
      .default(false),
    /** When a Parent or an admin disabled the member; null while active. */
    disabledAt: integer("disabled_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /**
     * The confirmed email, trimmed and lowercase; only the member sets it (0013), and only a link
     * opened or a verified linked account confirms it
     * (docs/accounts-and-access/decisions/0027-confirmed-email.md).
     */
    email: text("email").unique(),
    /** An email the member typed, waiting for its confirmation link; never unique, used for nothing. */
    pendingEmail: text("pending_email"),
    /** One of the UI languages; null follows the instance's default language. */
    language: text("language").$type<Language>(),
    /**
     * An IANA time zone the member picked (docs/accounts-and-access/decisions/0025-member-time-zone.md);
     * null follows the family's, which is never copied here.
     */
    timeZone: text("time_zone"),
    /** The member's WebAuthn user handle, 32 random bytes made with their first passkey; never their id. */
    webauthnUserId: blob("webauthn_user_id", { mode: "buffer" }).unique(),
    /** docs/design-system/decisions/0007-member-colours.md: given on joining, changeable. */
    colour: text("colour", { enum: memberColours }).notNull(),
    /** A colour the member picked themselves (0007), shown instead of `colour`; null shows `colour`. */
    customColour: text("custom_colour").$type<CustomMemberColour>(),
    /** docs/accounts-and-access/decisions/0020-profile-birthday.md: a day and month, maybe a year. */
    birthdayDay: integer("birthday_day"),
    birthdayMonth: integer("birthday_month"),
    birthdayYear: integer("birthday_year"),
    /** The avatar photo; a file deleted from under it leaves the member with their initials. */
    avatarFileId: text("avatar_file_id").references(() => files.id, { onDelete: "set null" }),
    /**
     * When the member left or was removed (docs/accounts-and-access/decisions/0014-leaving-and-removing.md);
     * null while they are in the family. The row stays, cleared, so shared items keep their name.
     */
    removedAt: integer("removed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("members_family_idx").on(table.familyId, table.createdAt),
    check("members_role_check", sql`${table.role} IN ('parent', 'child')`),
    // Only a Parent may be an admin (docs/accounts-and-access/decisions/0010-several-admins.md).
    check("members_admin_is_parent_check", sql`${table.isAdmin} = 0 OR ${table.role} = 'parent'`),
    check(
      "members_colour_check",
      sql`${table.colour} IN (${sql.raw(memberColours.map((colour) => `'${colour}'`).join(", "))})`,
    ),
    // `#rrggbb` in lowercase, as the contracts take it.
    check(
      "members_custom_colour_check",
      sql`${table.customColour} IS NULL OR (length(${table.customColour}) = 7 AND ${table.customColour} GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]')`,
    ),
    // A day and month together, a year only with them, each in its range.
    check(
      "members_birthday_check",
      sql`(${table.birthdayDay} IS NULL) = (${table.birthdayMonth} IS NULL) AND (${table.birthdayYear} IS NULL OR ${table.birthdayDay} IS NOT NULL)`,
    ),
    check("members_birthday_day_check", sql`${table.birthdayDay} BETWEEN 1 AND 31`),
    check("members_birthday_month_check", sql`${table.birthdayMonth} BETWEEN 1 AND 12`),
    check("members_birthday_year_check", sql`${table.birthdayYear} >= 1900`),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** The SHA-256 of the session token; the token itself is never stored. */
    tokenHash: blob("token_hash", { mode: "buffer" }).notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }).notNull(),
    recentSignInAt: integer("recent_sign_in_at", { mode: "timestamp_ms" }).notNull(),
    /** Signed in on a shared device, with its shorter lifetimes; sessions before it are own-device. */
    sharedDevice: integer("shared_device", { mode: "boolean" }).notNull().default(false),
    /** A browser's, by cookie, or the native app's, by bearer token; sessions before it are a browser's. */
    client: text("client", { enum: ["browser", "app"] })
      .notNull()
      .default("browser"),
    /** The browser's or app's user agent at sign-in, at most 512 characters. */
    userAgent: text("user_agent"),
    /** The client's address at sign-in. */
    ip: text("ip"),
  },
  (table) => [
    index("sessions_family_member_idx").on(table.familyId, table.memberId),
    check("sessions_client_check", sql`${table.client} IN ('browser', 'app')`),
    // An app is always on the member's own device (0008).
    check(
      "sessions_app_own_device_check",
      sql`${table.client} = 'browser' OR ${table.sharedDevice} = 0`,
    ),
  ],
);

/**
 * The apps assistants sign in from (docs/integrations/assistants.md#signing-in), registered or known
 * by their metadata document, whose address is then the id. Swept once unused or left by all.
 */
export const oauthClients = sqliteTable(
  "oauth_clients",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    name: text("name").notNull(),
    redirectUris: text("redirect_uris", { mode: "json" }).$type<readonly string[]>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When it last got tokens; null until a member connects it. */
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("oauth_clients_family_idx").on(table.familyId)],
);

/**
 * The family's connections (docs/integrations/api.md#tables): members' assistants and integration
 * sessions. An ended row stays, for its name on what was made through it.
 */
export const connections = sqliteTable(
  "connections",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    kind: text("kind", { enum: ["assistant", "integration-session"] }).notNull(),
    name: text("name").notNull(),
    madeBy: text("made_by")
      .notNull()
      .references(() => members.id),
    /** The member an assistant acts as; null for an integration session, which acts as itself. */
    memberId: text("member_id").references(() => members.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** Moves at most once a minute, as a session's; null until first used. */
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
    sendNotifications: integer("send_notifications", { mode: "boolean" }).notNull().default(false),
    createTasks: integer("create_tasks", { mode: "boolean" }).notNull().default(false),
    knowWhoIsHome: integer("know_who_is_home", { mode: "boolean" }).notNull().default(false),
    /** The app an assistant signed in from; null for an integration session, or once it is deleted. */
    clientId: text("client_id").references(() => oauthClients.id, { onDelete: "set null" }),
    /** Whether an assistant given Calendar also reads outside calendars. */
    outsideCalendars: integer("outside_calendars", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    index("connections_family_member_idx").on(table.familyId, table.memberId),
    // An assistant always acts as a member, and an integration session never does.
    check(
      "connections_kind_member_check",
      sql`(${table.kind} = 'assistant' AND ${table.memberId} IS NOT NULL) OR (${table.kind} = 'integration-session' AND ${table.memberId} IS NULL)`,
    ),
  ],
);

/** The modules a connection may reach, with its permission on each; no row is none. */
export const connectionModules = sqliteTable(
  "connection_modules",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    connectionId: text("connection_id")
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    moduleKey: text("module_key").notNull(),
    permission: text("permission", { enum: ["edit", "view", "none"] }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.connectionId, table.moduleKey] }),
    check(
      "connection_modules_permission_check",
      sql`${table.permission} IN ('edit', 'view', 'none')`,
    ),
  ],
);

/** The tokens connections are opened with, only as hashes; ending a connection deletes its own. */
export const connectionTokens = sqliteTable(
  "connection_tokens",
  {
    /** The SHA-256 of the token; the token itself is never stored. */
    tokenHash: blob("token_hash", { mode: "buffer" }).primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    connectionId: text("connection_id")
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    /** What it opens: the REST API and live events, or an assistant's MCP access or refresh. */
    kind: text("kind", {
      enum: ["integration-session", "assistant-access", "assistant-refresh"],
    }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When an assistant's token stops working; null for an integration session's, which has no end. */
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    /** When a refresh token was used for a new one; its row stays, so a later use is caught. */
    replacedAt: integer("replaced_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("connection_tokens_family_connection_idx").on(table.familyId, table.connectionId),
    check(
      "connection_tokens_kind_check",
      sql`${table.kind} IN ('integration-session', 'assistant-access', 'assistant-refresh')`,
    ),
  ],
);

export const setupLinks = sqliteTable(
  "setup_links",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The SHA-256 of the link's token; the token itself is never stored. */
    tokenHash: blob("token_hash", { mode: "buffer" }).notNull().unique(),
    purpose: text("purpose", { enum: ["first-admin", "member", "admin-reset"] }).notNull(),
    /** The member a `member` or `admin-reset` link sets up. */
    memberId: text("member_id").references(() => members.id, { onDelete: "cascade" }),
    /** The member who made the link; null when the server command did. */
    createdBy: text("created_by").references(() => members.id, { onDelete: "set null" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("setup_links_family_purpose_idx").on(table.familyId, table.purpose, table.memberId),
    check(
      "setup_links_purpose_check",
      sql`${table.purpose} IN ('first-admin', 'member', 'admin-reset')`,
    ),
    check(
      "setup_links_member_check",
      sql`(${table.purpose} IN ('member', 'admin-reset')) = (${table.memberId} IS NOT NULL)`,
    ),
  ],
);

/**
 * docs/accounts-and-access/decisions/0027-confirmed-email.md: the single-use links sent to members'
 * pending emails, 24 hours each; a newer one deletes the member's older ones.
 */
export const emailConfirmations = sqliteTable(
  "email_confirmations",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** The pending email the link was sent to. */
    email: text("email").notNull(),
    /** The SHA-256 of the link's token; the token itself is never stored. */
    tokenHash: blob("token_hash", { mode: "buffer" }).notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("email_confirmations_family_member_idx").on(table.familyId, table.memberId)],
);

/**
 * docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md: a member's authenticator
 * apps (`totp`) and passkeys; a passkey keeps its credential in columns of its own.
 */
export const secondFactors = sqliteTable(
  "second_factors",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["totp", "passkey"] }).notNull(),
    /** The member's name for it, such as the authenticator app's. */
    name: text("name").notNull(),
    /** A TOTP secret sealed with the instance's secret key; null for a passkey. */
    secretSealed: blob("secret_sealed", { mode: "buffer" }),
    /** The last TOTP time step a code was accepted for, so no code works twice. */
    lastUsedStep: integer("last_used_step"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    /** A passkey's credential id, base64url; unique across the instance, as a sign-in finds it. */
    credentialId: text("credential_id").unique(),
    /** A passkey's COSE public key. */
    publicKey: blob("public_key", { mode: "buffer" }),
    signCount: integer("sign_count"),
    /** A JSON array of the transports the browser named. */
    transports: text("transports", { mode: "json" }).$type<readonly string[]>(),
    aaguid: text("aaguid"),
    backedUp: integer("backed_up", { mode: "boolean" }),
  },
  (table) => [
    index("second_factors_family_member_idx").on(table.familyId, table.memberId),
    check("second_factors_kind_check", sql`${table.kind} IN ('totp', 'passkey')`),
    check(
      "second_factors_totp_secret_check",
      sql`${table.kind} <> 'totp' OR ${table.secretSealed} IS NOT NULL`,
    ),
    check(
      "second_factors_passkey_check",
      sql`${table.kind} <> 'passkey' OR (${table.credentialId} IS NOT NULL AND ${table.publicKey} IS NOT NULL AND ${table.signCount} IS NOT NULL)`,
    ),
  ],
);

/**
 * A WebAuthn ceremony's challenge, from its options to its finish: 5 minutes, used once. The
 * browser holds its id in the `__Host-nha_webauthn` cookie.
 */
export const webauthnChallenges = sqliteTable(
  "webauthn_challenges",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id").references(() => members.id, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => sessions.id, { onDelete: "cascade" }),
    setupLinkId: text("setup_link_id").references(() => setupLinks.id, { onDelete: "cascade" }),
    invitationId: text("invitation_id").references(() => invitations.id, { onDelete: "cascade" }),
    purpose: text("purpose", {
      enum: ["register", "sign-in", "second-factor", "confirm", "setup", "join"],
    }).notNull(),
    /** The challenge sent to the browser, base64url. */
    challenge: text("challenge").notNull(),
    /** The user handle a new passkey was made for, when its member doesn't exist yet. */
    userHandle: blob("user_handle", { mode: "buffer" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("webauthn_challenges_family_expires_idx").on(table.familyId, table.expiresAt),
    index("webauthn_challenges_family_member_idx").on(table.familyId, table.memberId),
    check(
      "webauthn_challenges_purpose_check",
      sql`${table.purpose} IN ('register', 'sign-in', 'second-factor', 'confirm', 'setup', 'join')`,
    ),
  ],
);

/** Ten single-use codes a member with a second factor signs in with when it is out of reach. */
export const recoveryCodes = sqliteTable(
  "recovery_codes",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** The HMAC-SHA256 of the code under a key derived from the secret key; never the code. */
    codeHash: blob("code_hash", { mode: "buffer" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("recovery_codes_family_member_idx").on(table.familyId, table.memberId)],
);

/**
 * A sign-in waiting for its second factor: the password was right, the code is still due. It lasts
 * 5 minutes and is void after 5 wrong codes.
 */
export const signInChallenges = sqliteTable(
  "sign_in_challenges",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** The SHA-256 of the challenge's token; the token itself is only in the browser's cookie. */
    tokenHash: blob("token_hash", { mode: "buffer" }).notNull().unique(),
    /** What the member picked at sign-in, which the session starts with. */
    sharedDevice: integer("shared_device", { mode: "boolean" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    /** The SSO provider the sign-in's first step was with; null for a password. */
    ssoProviderId: text("sso_provider_id"),
  },
  (table) => [index("sign_in_challenges_family_member_idx").on(table.familyId, table.memberId)],
);

export const invitations = sqliteTable(
  "invitations",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The SHA-256 of the invitation's token; the token itself is never stored. */
    tokenHash: blob("token_hash", { mode: "buffer" }).notNull().unique(),
    /** The role the invitee joins with; never as an admin. */
    role: text("role", { enum: ["parent", "child"] }).notNull(),
    /** The admin who made it; null once they are no longer a member. */
    createdBy: text("created_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    usedByMemberId: text("used_by_member_id").references(() => members.id, {
      onDelete: "set null",
    }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    /** The invitee's address, trimmed and lowercased; null for a link to copy only. */
    email: text("email"),
    /** The language of its email; null follows the instance's default language. */
    language: text("language").$type<Language>(),
    /** When its email was last sent; null when it never was. */
    emailedAt: integer("emailed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("invitations_family_created_idx").on(table.familyId, table.createdAt),
    check("invitations_role_check", sql`${table.role} IN ('parent', 'child')`),
  ],
);

/**
 * docs/accounts-and-access/decisions/0002-sso-providers.md: an SSO provider an admin set up. Its
 * issuer is unique in the family, so Google and GitHub, whose issuers are fixed, are there once.
 */
export const ssoProviders = sqliteTable(
  "sso_providers",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    kind: text("kind", {
      enum: ["google", "github", "facebook", "microsoft", "apple", "oidc"],
    }).notNull(),
    name: text("name").notNull(),
    /** Exactly as discovery answers it; links match on it, so it never changes while any exist. */
    issuer: text("issuer").notNull(),
    clientId: text("client_id").notNull(),
    /**
     * The client secret sealed with the instance's secret key, or an Apple provider's private key;
     * it is never answered.
     */
    clientSecretSealed: blob("client_secret_sealed", { mode: "buffer" }).notNull(),
    /** An Apple provider's Team ID and Key ID (0030); null for the other kinds. */
    appleTeamId: text("apple_team_id"),
    appleKeyId: text("apple_key_id"),
    enabled: integer("enabled", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("sso_providers_family_issuer_unique").on(table.familyId, table.issuer),
    check(
      "sso_providers_kind_check",
      sql`${table.kind} IN ('google', 'github', 'facebook', 'microsoft', 'apple', 'oidc')`,
    ),
    check(
      "sso_providers_apple_key_check",
      sql`(${table.kind} = 'apple') = (${table.appleTeamId} IS NOT NULL) AND (${table.kind} = 'apple') = (${table.appleKeyId} IS NOT NULL)`,
    ),
  ],
);

/**
 * A member's SSO sign-in: the provider's (issuer, subject), which alone matches a sign-in, never
 * the email. The issuer is copied from the provider, so the link keeps its identity on its own.
 */
export const ssoLinks = sqliteTable(
  "sso_links",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    providerId: text("provider_id")
      .notNull()
      .references(() => ssoProviders.id),
    issuer: text("issuer").notNull(),
    subject: text("subject").notNull(),
    /** What the provider said the email was at the last sign-in; never matched on (0002). */
    email: text("email"),
    /** Whether the provider marked `email` verified at the last sign-in (0027). */
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    uniqueIndex("sso_links_issuer_subject_unique").on(table.issuer, table.subject),
    index("sso_links_family_member_idx").on(table.familyId, table.memberId),
    index("sso_links_family_provider_idx").on(table.familyId, table.providerId),
  ],
);

/**
 * One round trip to a provider, from its start to its callback: 10 minutes, used once. The browser
 * holds the flow's token in the `__Host-nha_sso` cookie; the row holds what the callback checks.
 */
export const ssoFlows = sqliteTable(
  "sso_flows",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The SHA-256 of the flow's token; the token itself is only in the browser's cookie. */
    flowTokenHash: blob("flow_token_hash", { mode: "buffer" }).notNull().unique(),
    purpose: text("purpose", { enum: ["sign-in", "link", "confirm", "join"] }).notNull(),
    providerId: text("provider_id")
      .notNull()
      .references(() => ssoProviders.id, { onDelete: "cascade" }),
    /** The member who links or confirms; null for a sign-in or a join. */
    memberId: text("member_id").references(() => members.id, { onDelete: "cascade" }),
    /** The session a confirm renews; the Strict session cookie isn't sent on the callback. */
    sessionId: text("session_id").references(() => sessions.id, { onDelete: "cascade" }),
    invitationId: text("invitation_id").references(() => invitations.id, { onDelete: "cascade" }),
    /** What the invitee typed on /join, for a join. */
    joinUsername: text("join_username"),
    joinDisplayName: text("join_display_name"),
    /** The PKCE code verifier, sealed with the instance's secret key. */
    codeVerifierSealed: blob("code_verifier_sealed", { mode: "buffer" }).notNull(),
    /** Null for GitHub, which has no ID token. */
    nonce: text("nonce"),
    state: text("state").notNull(),
    sharedDevice: integer("shared_device", { mode: "boolean" }).notNull(),
    /** A path on this instance to go back to afterwards. */
    returnTo: text("return_to"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    /**
     * The answer a provider posted to the callback (`form_post`), sealed for the flow, until the
     * browser brings it back with the flow's cookie (0030).
     */
    postedCallbackSealed: blob("posted_callback_sealed", { mode: "buffer" }),
    /** The SHA-256 of the one-time reference the browser brings the posted answer back with. */
    postedReferenceHash: blob("posted_reference_hash", { mode: "buffer" }),
  },
  (table) => [
    index("sso_flows_family_expires_idx").on(table.familyId, table.expiresAt),
    check(
      "sso_flows_purpose_check",
      sql`${table.purpose} IN ('sign-in', 'link', 'confirm', 'join')`,
    ),
    check(
      "sso_flows_member_check",
      sql`(${table.purpose} IN ('link', 'confirm')) = (${table.memberId} IS NOT NULL)`,
    ),
    check(
      "sso_flows_join_check",
      sql`(${table.purpose} = 'join') = (${table.invitationId} IS NOT NULL AND ${table.joinUsername} IS NOT NULL AND ${table.joinDisplayName} IS NOT NULL)`,
    ),
    check(
      "sso_flows_posted_check",
      sql`(${table.postedCallbackSealed} IS NULL) = (${table.postedReferenceHash} IS NULL)`,
    ),
  ],
);

/**
 * docs/accounts-and-access/decisions/0016-mobile-app-sign-in.md: a one-time code the server sent to
 * the native app's link, which the app swaps with its PKCE verifier for a bearer token. 60 seconds,
 * used once; a used row stays until it expires, so a second swap is caught as a reuse.
 */
export const appSignInCodes = sqliteTable(
  "app_sign_in_codes",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** The SHA-256 of the code; the code itself is only in the app's link. */
    codeHash: blob("code_hash", { mode: "buffer" }).notNull().unique(),
    /** The base64url SHA-256 of the app's PKCE verifier. */
    codeChallenge: text("code_challenge").notNull(),
    redirectUri: text("redirect_uri").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    /** The app session the swap started; null before it, or once that session is gone. */
    sessionId: text("session_id").references(() => sessions.id, { onDelete: "set null" }),
    /** The browser's address and user agent when the member confirmed. */
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (table) => [index("app_sign_in_codes_family_expires_idx").on(table.familyId, table.expiresAt)],
);

/**
 * docs/accounts-and-access/decisions/0026-phone-google-account-sign-in.md: a nonce the native app
 * passed to Android's account picker, which one Google account sign-in uses up. 5 minutes; a used
 * row stays until the hourly sweep, so a second sign-in with it finds it used.
 */
export const googleSignInNonces = sqliteTable(
  "google_sign_in_nonces",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The SHA-256 of the nonce; the nonce itself is only in the app and Google's ID token. */
    nonceHash: blob("nonce_hash", { mode: "buffer" }).notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("google_sign_in_nonces_family_expires_idx").on(table.familyId, table.expiresAt),
  ],
);

/**
 * docs/integrations/assistants.md#signing-in: a one-time code sent to an assistant's app, with what
 * the member allowed it. A used row outlives its 60 seconds, so a second use is still caught.
 */
export const oauthCodes = sqliteTable(
  "oauth_codes",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.id, { onDelete: "cascade" }),
    /** The SHA-256 of the code; the code itself is only in the way back. */
    codeHash: blob("code_hash", { mode: "buffer" }).notNull().unique(),
    /** The base64url SHA-256 of the app's PKCE verifier. */
    codeChallenge: text("code_challenge").notNull(),
    redirectUri: text("redirect_uri").notNull(),
    /** The keys of the modules the member ticked. */
    modules: text("modules", { mode: "json" }).$type<readonly string[]>().notNull(),
    outsideCalendars: integer("outside_calendars", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    /** The connection its use made; null before it. */
    connectionId: text("connection_id").references(() => connections.id, { onDelete: "set null" }),
  },
  (table) => [index("oauth_codes_family_expires_idx").on(table.familyId, table.expiresAt)],
);

/** Whether members may connect an assistant, and the modules offered; no row is the defaults. */
export const assistantSettings = sqliteTable("assistant_settings", {
  familyId: text("family_id")
    .primaryKey()
    .references(() => families.id),
  allowed: integer("allowed", { mode: "boolean" }).notNull(),
  modules: text("modules", { mode: "json" }).$type<readonly string[]>().notNull(),
  changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  changedBy: text("changed_by")
    .notNull()
    .references(() => members.id),
});
