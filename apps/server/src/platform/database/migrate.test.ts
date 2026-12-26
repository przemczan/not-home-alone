import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { pino } from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dataPaths, ensureDataFolders, type DataPaths } from "../paths.ts";
import { migrate, MigrationError, prepareDatabase, type MigrateOptions } from "./migrate.ts";
import { IN_MEMORY, openDatabase, type Database } from "./open.ts";

const logger = pino({ level: "silent" });
const migrationsFolder = new URL("../../../drizzle/", import.meta.url).pathname;

function tables(database: Database): string[] {
  return database.sqlite
    .prepare<[], { name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    .all()
    .map((row) => row.name);
}

function appliedTags(database: Database): string[] {
  return database.sqlite
    .prepare<[], { tag: string }>("SELECT tag FROM schema_migrations ORDER BY tag")
    .all()
    .map((row) => row.tag);
}

/** Writes a drizzle-kit-like migrations folder holding the given migrations, in order. */
async function writeMigrations(folder: string, migrations: Record<string, string>): Promise<void> {
  await mkdir(join(folder, "meta"), { recursive: true });
  const entries = Object.keys(migrations).map((tag, idx) => ({
    idx,
    tag,
    when: idx,
    breakpoints: true,
  }));
  await writeFile(join(folder, "meta", "_journal.json"), JSON.stringify({ entries }));
  for (const [tag, sql] of Object.entries(migrations)) {
    await writeFile(join(folder, `${tag}.sql`), sql);
  }
}

/** A calendar event's row as later migrations keep it: with no place link, added by 0060. */
function withoutPlaceLink(row: Record<string, unknown>): Record<string, unknown> {
  return { ...row, place_link_module: null, place_link_item_id: null };
}

describe("migrate", () => {
  it("creates the tables on a fresh database, then applies nothing", () => {
    const database = openDatabase(IN_MEMORY);
    const options = {
      migrationsFolder,
      backupsFolder: "/nonexistent",
      snapshotWorkFolder: "/nonexistent",
      logger,
    };
    expect(migrate(database, options)).toEqual({
      applied: [
        "0000_families",
        "0001_accounts",
        "0002_module_switches",
        "0003_shopping_list",
        "0004_files",
        "0005_uploads",
        "0006_audit_log",
        "0007_session_lifetimes",
        "0008_members_and_invitations",
        "0009_member_profiles",
        "0010_family_settings",
        "0011_member_module_permissions",
        "0012_second_factors",
        "0013_sso",
        "0014_passkeys",
        "0015_members_removed_at",
        "0016_notifications",
        "0017_reminders",
        "0018_free_space_alerts",
        "0019_push_subscriptions",
        "0020_notification_settings",
        "0021_backups",
        "0022_backup_failure",
        "0023_update_runs",
        "0024_release_checks",
        "0025_shopping_item_fields",
        "0026_shopping_list_private_lists",
        "0027_shopping_history",
        "0028_shopping_applied_changes",
        "0029_tasks",
        "0030_recurring_tasks",
        "0031_task_approval_and_points",
        "0032_task_rewards",
        "0033_task_comments",
        "0034_task_reminder_settings",
        "0035_notes",
        "0036_calendar_events",
        "0037_calendar_birth_year",
        "0038_calendar_reminders",
        "0039_calendar_comments",
        "0040_calendar_feed_links",
        "0041_chat",
        "0042_chat_replies_reactions_pins",
        "0043_chat_read_positions",
        "0044_chat_files",
        "0045_chat_image_copies",
        "0046_rewards_module",
        "0047_app_sign_in",
        "0048_push_subscription_kind",
        "0049_google_sign_in_nonces",
        "0050_chat_message_links",
        "0051_email_settings",
        "0052_invitation_email",
        "0053_confirmed_email",
        "0054_notification_email",
        "0055_release_check_tag",
        "0056_sso_facebook_microsoft",
        "0057_release_check_include_betas",
        "0058_member_custom_colour",
        "0059_apple_sign_in",
        "0060_location",
        "0061_location_hosted_map",
        "0062_calendar_place_links",
        "0063_place_icon",
        "20261223191818_chat_polls",
        "20261224083210_outside_calendars",
        "20261224030914_documents",
        "20261224040718_document_reminders",
        "20261224044307_add_document_updated_by",
        "20261224142738_location_moving",
        "20261224150557_backup_retention",
        "20261226005749_connections",
        "20261226074513_assistant_sign_in",
        "20261226091531_home_or_away",
        "20261226104151_connection_tasks",
        "20261226115551_ai_provider",
        "20261226134534_chat_posted_by_module",
        "20261226151348_webhooks",
      ],
      snapshot: undefined,
    });
    expect(tables(database)).toEqual(
      expect.arrayContaining([
        "families",
        "files",
        "file_deletions",
        "file_settings",
        "backup_retention",
        "uploads",
        "audit_log",
        "security_settings",
        "invitations",
        "member_module_permissions",
        "second_factors",
        "recovery_codes",
        "sign_in_challenges",
        "sso_providers",
        "sso_links",
        "sso_flows",
        "google_sign_in_nonces",
        "email_confirmations",
        "webauthn_challenges",
        "notifications",
        "reminders",
        "free_space_alerts",
        "push_subscriptions",
        "notification_type_settings",
        "notification_quiet_hours",
        "update_runs",
        "release_checks",
        "shopping_category_order",
        "shopping_list_pins",
        "shopping_history",
        "shopping_favourites",
        "shopping_applied_changes",
        "tasks",
        "task_checklist_steps",
        "task_series",
        "task_points_entries",
        "task_rewards",
        "task_reward_purchases",
        "task_comments",
        "task_reminder_settings",
        "notes",
        "note_folders",
        "note_filings",
        "note_checklist_items",
        "note_versions",
        "calendar_events",
        "calendar_event_exclusions",
        "calendar_event_participants",
        "calendar_reminder_settings",
        "calendar_event_member_reminders",
        "chat_conversations",
        "chat_conversation_members",
        "chat_messages",
        "chat_message_mentions",
        "chat_message_reactions",
        "chat_message_pins",
        "chat_polls",
        "chat_poll_options",
        "chat_poll_votes",
        "chat_read_positions",
        "chat_message_files",
        "location_positions",
        "location_latest",
        "location_sharing",
        "location_sharing_choices",
        "location_temporary_shares",
        "location_sharing_periods",
        "location_places",
        "location_place_alerts",
        "location_place_presence",
        "location_settings",
        "documents",
        "document_periods",
        "document_files",
        "document_viewers",
        "document_reminders",
        "document_reminded_members",
        "webhooks",
        "webhook_outbox",
        "webhook_deliveries",
      ]),
    );
    expect(migrate(database, options).applied).toEqual([]);
    expect(appliedTags(database)).toEqual([
      "0000_families",
      "0001_accounts",
      "0002_module_switches",
      "0003_shopping_list",
      "0004_files",
      "0005_uploads",
      "0006_audit_log",
      "0007_session_lifetimes",
      "0008_members_and_invitations",
      "0009_member_profiles",
      "0010_family_settings",
      "0011_member_module_permissions",
      "0012_second_factors",
      "0013_sso",
      "0014_passkeys",
      "0015_members_removed_at",
      "0016_notifications",
      "0017_reminders",
      "0018_free_space_alerts",
      "0019_push_subscriptions",
      "0020_notification_settings",
      "0021_backups",
      "0022_backup_failure",
      "0023_update_runs",
      "0024_release_checks",
      "0025_shopping_item_fields",
      "0026_shopping_list_private_lists",
      "0027_shopping_history",
      "0028_shopping_applied_changes",
      "0029_tasks",
      "0030_recurring_tasks",
      "0031_task_approval_and_points",
      "0032_task_rewards",
      "0033_task_comments",
      "0034_task_reminder_settings",
      "0035_notes",
      "0036_calendar_events",
      "0037_calendar_birth_year",
      "0038_calendar_reminders",
      "0039_calendar_comments",
      "0040_calendar_feed_links",
      "0041_chat",
      "0042_chat_replies_reactions_pins",
      "0043_chat_read_positions",
      "0044_chat_files",
      "0045_chat_image_copies",
      "0046_rewards_module",
      "0047_app_sign_in",
      "0048_push_subscription_kind",
      "0049_google_sign_in_nonces",
      "0050_chat_message_links",
      "0051_email_settings",
      "0052_invitation_email",
      "0053_confirmed_email",
      "0054_notification_email",
      "0055_release_check_tag",
      "0056_sso_facebook_microsoft",
      "0057_release_check_include_betas",
      "0058_member_custom_colour",
      "0059_apple_sign_in",
      "0060_location",
      "0061_location_hosted_map",
      "0062_calendar_place_links",
      "0063_place_icon",
      "20261223191818_chat_polls",
      "20261224030914_documents",
      "20261224040718_document_reminders",
      "20261224044307_add_document_updated_by",
      "20261224083210_outside_calendars",
      "20261224142738_location_moving",
      "20261224150557_backup_retention",
      "20261226005749_connections",
      "20261226074513_assistant_sign_in",
      "20261226091531_home_or_away",
      "20261226104151_connection_tasks",
      "20261226115551_ai_provider",
      "20261226134534_chat_posted_by_module",
      "20261226151348_webhooks",
    ]);
    database.sqlite.close();
  });

  describe("on a file database", () => {
    let root: string;
    let paths: DataPaths;
    beforeEach(async () => {
      root = await mkdtemp(join(tmpdir(), "nothomealone-migrate-"));
      paths = dataPaths(join(root, "data"));
      ensureDataFolders(paths);
    });
    afterEach(async () => {
      await rm(root, { recursive: true, force: true });
    });

    /** The options `prepareDatabase` migrates `paths`' database with, from `folder`. */
    function fileOptions(folder: string): MigrateOptions {
      return {
        migrationsFolder: folder,
        backupsFolder: paths.backups,
        snapshotWorkFolder: paths.snapshotWork,
        logger,
      };
    }

    const good = "CREATE TABLE `good` (`id` text PRIMARY KEY NOT NULL);";
    const bad =
      "CREATE TABLE `partial` (`id` text);\n--> statement-breakpoint\nINSERT INTO `missing` VALUES (1);";

    it("rolls a failed migration back, keeps the ones before it and leaves a snapshot", async () => {
      const folder = join(root, "migrations");
      await writeMigrations(folder, { "0000_good": good, "0001_bad": bad });
      const database = openDatabase(paths.database);
      let error: unknown;
      try {
        migrate(database, fileOptions(folder));
      } catch (thrown) {
        error = thrown;
      }

      expect(error).toBeInstanceOf(MigrationError);
      expect(error).toMatchObject({
        tag: "0001_bad",
        message: "Migration 0001_bad failed and was rolled back: no such table: missing",
      });
      expect(tables(database)).toEqual(["good", "schema_migrations"]);
      expect(appliedTags(database)).toEqual(["0000_good"]);
      expect(database.sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
      expect(await readdir(paths.backups)).toEqual([
        expect.stringMatching(/^pre-migration-\d{8}T\d{9}Z\.sqlite$/),
      ]);
      database.sqlite.close();
    });

    it("refuses a migration that leaves a dangling foreign key", async () => {
      const folder = join(root, "migrations");
      await writeMigrations(folder, {
        "0000_parent": "CREATE TABLE `parent` (`id` text PRIMARY KEY NOT NULL);",
        "0001_child":
          "CREATE TABLE `child` (`parent_id` text NOT NULL REFERENCES `parent`(`id`));\n--> statement-breakpoint\nINSERT INTO `child` VALUES ('nobody');",
      });
      const database = openDatabase(paths.database);
      expect(() => migrate(database, fileOptions(folder))).toThrow(/0001_child/);
      expect(tables(database)).not.toContain("child");
      database.sqlite.close();
    });

    it("makes the snapshot in the local work folder and copies it whole and private into backups", async () => {
      const folder = join(root, "migrations");
      await writeMigrations(folder, { "0000_good": good });
      const database = openDatabase(paths.database);
      database.sqlite.exec("CREATE TABLE `kept` (`id` text); INSERT INTO `kept` VALUES ('row');");
      const { snapshot } = migrate(database, fileOptions(folder));
      database.sqlite.close();

      expect(snapshot).toBeDefined();
      const copy = new BetterSqlite3(snapshot ?? "", { readonly: true });
      try {
        expect(copy.pragma("integrity_check", { simple: true })).toBe("ok");
        expect(copy.prepare("SELECT id FROM kept").pluck().all()).toEqual(["row"]);
      } finally {
        copy.close();
      }
      expect((await stat(snapshot ?? "")).mode & 0o777).toBe(0o600);
      expect(await readdir(paths.snapshotWork)).toEqual([]);
    });

    it("keeps only the newest snapshot after a successful run", async () => {
      const folder = join(root, "migrations");
      await writeMigrations(folder, { "0000_good": good });
      const database = openDatabase(paths.database);
      const options = fileOptions(folder);
      const first = migrate(database, { ...options, now: () => new Date("2026-01-01T00:00:00Z") });
      await writeMigrations(folder, {
        "0000_good": good,
        "0001_more": "CREATE TABLE `more` (`id` text);",
      });
      const second = migrate(database, { ...options, now: () => new Date("2026-02-01T00:00:00Z") });

      expect(first.snapshot).toBe(join(paths.backups, "pre-migration-20260101T000000000Z.sqlite"));
      expect(second.applied).toEqual(["0001_more"]);
      expect(await readdir(paths.backups)).toEqual(["pre-migration-20260201T000000000Z.sqlite"]);
      database.sqlite.close();
    });

    it("upgrades a database the previous release left, keeping its rows", async () => {
      const tags = (await readdir(migrationsFolder))
        .filter((file) => file.endsWith(".sql"))
        .map((file) => file.slice(0, -".sql".length))
        .toSorted();
      const newest = tags.at(-1);
      const previousRelease = join(root, "previous-release");
      const previousMigrations: Record<string, string> = {};
      for (const tag of tags.slice(0, -1)) {
        previousMigrations[tag] = await readFile(join(migrationsFolder, `${tag}.sql`), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.prepare("INSERT INTO families (id, created_at) VALUES ('family', 0)").run();

      const upgrade = migrate(database, fileOptions(migrationsFolder));

      expect(upgrade.applied).toEqual([newest]);
      expect(appliedTags(database)).toEqual(tags);
      expect(database.sqlite.prepare("SELECT id FROM families").all()).toEqual([{ id: "family" }]);
      database.sqlite.close();
    });

    it("gives the shopping items there before item fields the defaults, keeping their rows", async () => {
      const before = "0025_shopping_item_fields";
      const previousRelease = join(root, "before-shopping-item-fields");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('member', 'family', 'ola', 'Ola', 'parent', 0, 0, 'red');
        INSERT INTO shopping_lists (id, family_id, name, owner_id, created_at, updated_at)
          VALUES ('list', 'family', 'Shop', 'member', 0, 0);
        INSERT INTO shopping_items (id, family_id, list_id, name, added_by, added_at, bought_by,
          bought_at, updated_at) VALUES ('item', 'family', 'list', 'milk', 'member', 0, 'member', 5, 5);
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM shopping_items").all()).toEqual([
        {
          id: "item",
          family_id: "family",
          list_id: "list",
          name: "milk",
          quantity_thousandths: 1000,
          unit: null,
          category: "other",
          note: null,
          added_by: "member",
          added_at: 0,
          bought_by: "member",
          bought_at: 5,
          counted_in_history: 0,
          updated_at: 5,
        },
      ]);
      expect(tables(database)).toContain("shopping_category_order");
      database.sqlite.close();
    });

    it("makes the shopping lists there before private lists shared and not archived, keeping their items", async () => {
      const before = "0026_shopping_list_private_lists";
      const previousRelease = join(root, "before-shopping-list-private-lists");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('member', 'family', 'ola', 'Ola', 'parent', 0, 0, 'red');
        INSERT INTO shopping_lists (id, family_id, name, owner_id, created_at, updated_at)
          VALUES ('list', 'family', 'Shop', 'member', 1, 2);
        INSERT INTO shopping_items (id, family_id, list_id, name, added_by, added_at, updated_at)
          VALUES ('item', 'family', 'list', 'milk', 'member', 0, 0);
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM shopping_lists").all()).toEqual([
        {
          id: "list",
          family_id: "family",
          name: "Shop",
          owner_id: "member",
          visibility: "shared",
          archived_at: null,
          created_at: 1,
          updated_at: 2,
        },
      ]);
      expect(database.sqlite.prepare("SELECT id FROM shopping_items").all()).toEqual([
        { id: "item" },
      ]);
      expect(tables(database)).toContain("shopping_list_pins");
      database.sqlite.close();
    });

    it("makes the sessions signed in before session lifetimes own-device ones", async () => {
      const before = "0007_session_lifetimes";
      const previousRelease = join(root, "before-session-lifetimes");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at)
          VALUES ('member', 'family', 'ola', 'Ola', 'parent', 1, 0);
        INSERT INTO sessions (id, family_id, member_id, token_hash, created_at, last_used_at,
          recent_sign_in_at) VALUES ('session', 'family', 'member', x'00', 0, 0, 0);
        INSERT INTO security_settings (family_id, audit_retention_days,
          sign_in_failures_per_minute, sign_in_failures_per_hour, changed_at, changed_by_member_id)
          VALUES ('family', 90, 30, 100, 0, 'member');
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite.prepare("SELECT shared_device, user_agent, ip FROM sessions").all(),
      ).toEqual([{ shared_device: 0, user_agent: null, ip: null }]);
      expect(
        database.sqlite
          .prepare(
            "SELECT own_idle_minutes, own_max_minutes, shared_idle_minutes, shared_max_minutes FROM security_settings",
          )
          .all(),
      ).toEqual([
        {
          own_idle_minutes: 43_200,
          own_max_minutes: 259_200,
          shared_idle_minutes: 60,
          shared_max_minutes: 720,
        },
      ]);
      database.sqlite.close();
    });

    it("gives the members there are already colours in the order they joined, per family", async () => {
      const before = "0009_member_profiles";
      const previousRelease = join(root, "before-member-profiles");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(
        "INSERT INTO families (id, created_at) VALUES ('big', 0), ('small', 0);",
      );
      const insert = database.sqlite.prepare<[string, string, string, string, number]>(
        `INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at)
          VALUES (?, ?, ?, ?, 'child', 0, ?)`,
      );
      const addMember = (id: string, familyId: string, joined: number): void => {
        insert.run(id, familyId, id, id, joined);
      };
      // Inserted out of order: the colours follow when each joined, not the row order.
      for (const joined of [9, 3, 1, 10, 5, 2, 7, 4, 8, 6]) {
        addMember(`big-${String(joined).padStart(2, "0")}`, "big", joined);
      }
      addMember("small-2", "small", 2);
      addMember("small-1", "small", 1);
      database.sqlite
        .prepare(
          "INSERT INTO sessions (id, family_id, member_id, token_hash, created_at, last_used_at, recent_sign_in_at) VALUES ('session', 'big', 'big-01', x'00', 0, 0, 0)",
        )
        .run();

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite
          .prepare(
            "SELECT id, colour, email, language, birthday_day, avatar_file_id FROM members ORDER BY id",
          )
          .all(),
      ).toEqual(
        [
          ["big-01", "red"],
          ["big-02", "orange"],
          ["big-03", "yellow"],
          ["big-04", "green"],
          ["big-05", "teal"],
          ["big-06", "blue"],
          ["big-07", "violet"],
          ["big-08", "pink"],
          ["big-09", "red"],
          ["big-10", "orange"],
          ["small-1", "red"],
          ["small-2", "orange"],
        ].map(([id, colour]) => ({
          id,
          colour,
          email: null,
          language: null,
          birthday_day: null,
          avatar_file_id: null,
        })),
      );
      // The rebuilt table kept the sessions pointing at it.
      expect(database.sqlite.prepare("SELECT member_id FROM sessions").all()).toEqual([
        { member_id: "big-01" },
      ]);
      expect(() =>
        database.sqlite.prepare("UPDATE members SET colour = 'black' WHERE id = 'big-01'").run(),
      ).toThrow(/CHECK constraint failed: members_colour_check/);
      expect(() =>
        database.sqlite
          .prepare("UPDATE members SET birthday_year = 2000 WHERE id = 'big-01'")
          .run(),
      ).toThrow(/CHECK constraint failed: members_birthday_check/);
      database.sqlite.close();
    });

    it("gives existing families no name or time zone, keeps their set-up links and allows admin-reset ones", async () => {
      const before = "0010_family_settings";
      const previousRelease = join(root, "before-family-settings");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('admin', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange');
        INSERT INTO setup_links (id, family_id, token_hash, purpose, member_id, created_by,
          expires_at, used_at)
          VALUES ('first', 'family', x'01', 'first-admin', NULL, NULL, 100, 50),
                 ('member', 'family', x'02', 'member', 'kid', 'admin', 200, NULL);
      `);
      const links = database.sqlite.prepare("SELECT * FROM setup_links ORDER BY id").all();

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT id, name, time_zone FROM families").all()).toEqual([
        { id: "family", name: null, time_zone: null },
      ]);
      expect(database.sqlite.prepare("SELECT * FROM setup_links ORDER BY id").all()).toEqual(links);
      const addLink = database.sqlite.prepare<[string, Buffer, string, string | null]>(
        "INSERT INTO setup_links (id, family_id, token_hash, purpose, member_id, expires_at) VALUES (?, 'family', ?, ?, ?, 300)",
      );
      addLink.run("reset", Buffer.from([3]), "admin-reset", "admin");
      expect(() => addLink.run("reset-nobody", Buffer.from([4]), "admin-reset", null)).toThrow(
        /CHECK constraint failed: setup_links_member_check/,
      );
      expect(() =>
        addLink.run("first-with-member", Buffer.from([5]), "first-admin", "admin"),
      ).toThrow(/CHECK constraint failed: setup_links_member_check/);
      expect(() => addLink.run("other", Buffer.from([6]), "invite", null)).toThrow(
        /CHECK constraint failed: setup_links_purpose_check/,
      );
      // The rebuilt table still goes with the member it sets up.
      database.sqlite.prepare("DELETE FROM members WHERE id = 'admin'").run();
      expect(database.sqlite.prepare("SELECT id FROM setup_links ORDER BY id").all()).toEqual([
        { id: "first" },
        { id: "member" },
      ]);
      expect(
        database.sqlite.prepare("SELECT created_by FROM setup_links WHERE id = 'member'").get(),
      ).toEqual({ created_by: null });
      database.sqlite.close();
    });

    it("keeps the tasks there are as they were once approval and points come, open or done", async () => {
      const before = "0031_task_approval_and_points";
      const previousRelease = join(root, "before-task-approval");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange');
        INSERT INTO task_series (id, family_id, owner_id, unit, interval, anchor_date, end_kind,
          copies_made, created_at, updated_at)
          VALUES ('series', 'family', 'parent', 'day', 1, '2026-03-01', 'never', 2, 0, 0);
        INSERT INTO tasks (id, family_id, owner_id, title, description, category, priority,
          assignee_id, private, due_date, status, done_by, done_at, created_at, updated_at,
          series_id, next_copy_id)
          VALUES ('next', 'family', 'parent', 'Dishes', '', 'cooking', 'medium', 'kid', 0,
                    '2026-03-02', 'open', NULL, NULL, 5, 5, 'series', NULL),
                 ('done', 'family', 'parent', 'Dishes', '', 'cooking', 'medium', 'kid', 0,
                    '2026-03-01', 'done', 'kid', 4, 1, 4, 'series', 'next');
        INSERT INTO task_checklist_steps (id, family_id, task_id, position, text, ticked)
          VALUES ('step', 'family', 'done', 0, 'Plates', 1);
      `);
      const steps = database.sqlite.prepare("SELECT * FROM task_checklist_steps").all();

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite
          .prepare(
            "SELECT id, status, done_by, done_at, series_id, next_copy_id, points_member_id, approved_by, sent_back_by FROM tasks ORDER BY id",
          )
          .all(),
      ).toEqual([
        {
          id: "done",
          status: "done",
          done_by: "kid",
          done_at: 4,
          series_id: "series",
          next_copy_id: "next",
          points_member_id: null,
          approved_by: null,
          sent_back_by: null,
        },
        {
          id: "next",
          status: "open",
          done_by: null,
          done_at: null,
          series_id: "series",
          next_copy_id: null,
          points_member_id: null,
          approved_by: null,
          sent_back_by: null,
        },
      ]);
      expect(database.sqlite.prepare("SELECT * FROM task_checklist_steps").all()).toEqual(steps);
      // A task may wait for approval now, and its points entry outlives it.
      database.sqlite.exec(`
        UPDATE tasks SET points = 5, status = 'waiting-for-approval', done_by = 'kid',
          done_at = 6, points_member_id = 'kid' WHERE id = 'next';
        INSERT INTO task_points_entries (id, family_id, member_id, kind, amount, task_id,
          task_title, by_member_id, created_at)
          VALUES ('entry', 'family', 'kid', 'task-approved', 5, 'next', 'Dishes', 'parent', 7);
        DELETE FROM tasks WHERE id = 'next';
      `);
      expect(
        database.sqlite.prepare("SELECT task_id, task_title FROM task_points_entries").all(),
      ).toEqual([{ task_id: null, task_title: "Dishes" }]);
      expect(
        database.sqlite.prepare("SELECT next_copy_id FROM tasks WHERE id = 'done'").get(),
      ).toEqual({ next_copy_id: null });
      expect(() =>
        database.sqlite.exec("UPDATE tasks SET status = 'waiting-for-approval' WHERE id = 'done'"),
      ).toThrow(/CHECK constraint failed: tasks_status_done_check/);
      database.sqlite.close();
    });

    it("keeps the points entries there are once rewards come, and lets an entry name a purchase", async () => {
      const before = "0032_task_rewards";
      const previousRelease = join(root, "before-task-rewards");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange');
        INSERT INTO tasks (id, family_id, owner_id, title, description, category, priority,
          assignee_id, private, points, status, done_by, done_at, points_member_id, approved_by,
          approved_at, created_at, updated_at)
          VALUES ('task', 'family', 'parent', 'Dishes', '', 'cooking', 'medium', 'kid', 0, 5,
                  'done', 'kid', 4, 'kid', 'parent', 5, 1, 5);
        INSERT INTO task_points_entries (id, family_id, member_id, kind, amount, reason, task_id,
          task_title, by_member_id, created_at)
          VALUES ('approved', 'family', 'kid', 'task-approved', 5, NULL, 'task', 'Dishes', 'parent', 5),
                 ('by-hand', 'family', 'kid', 'by-hand', -2, 'Broke a cup', NULL, NULL, 'parent', 6);
      `);
      const entries = database.sqlite
        .prepare("SELECT * FROM task_points_entries ORDER BY id")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite
          .prepare(
            "SELECT id, family_id, member_id, kind, amount, reason, task_id, task_title, by_member_id, created_at FROM task_points_entries ORDER BY id",
          )
          .all(),
      ).toEqual(entries);
      expect(database.sqlite.prepare("SELECT purchase_id FROM task_points_entries").all()).toEqual([
        { purchase_id: null },
        { purchase_id: null },
      ]);
      // A purchase's entry names it, and the purchase outlives its reward.
      database.sqlite.exec(`
        INSERT INTO task_rewards (id, family_id, name, description, cost, active, created_by, created_at)
          VALUES ('reward', 'family', 'Ice cream', '', 3, 1, 'parent', 7);
        INSERT INTO task_reward_purchases (id, family_id, reward_id, reward_name, points, member_id,
          status, bought_at)
          VALUES ('purchase', 'family', 'reward', 'Ice cream', 3, 'kid', 'waiting', 8);
        INSERT INTO task_points_entries (id, family_id, member_id, kind, amount, purchase_id,
          by_member_id, created_at)
          VALUES ('bought', 'family', 'kid', 'reward-bought', -3, 'purchase', 'kid', 8);
        DELETE FROM task_rewards WHERE id = 'reward';
      `);
      expect(
        database.sqlite.prepare("SELECT reward_id, reward_name FROM task_reward_purchases").get(),
      ).toEqual({ reward_id: null, reward_name: "Ice cream" });
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO task_points_entries (id, family_id, member_id, kind, amount, by_member_id, created_at)
            VALUES ('unnamed', 'family', 'kid', 'reward-bought', -3, 'kid', 9);
        `),
      ).toThrow(/CHECK constraint failed: task_points_entries_purchase_check/);
      database.sqlite.close();
    });

    it("keeps the tasks there are once comments come, and deletes a task's comments with it", async () => {
      const before = "0033_task_comments";
      const previousRelease = join(root, "before-task-comments");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange');
        INSERT INTO tasks (id, family_id, owner_id, title, description, category, priority,
          assignee_id, private, points, status, created_at, updated_at)
          VALUES ('dishes', 'family', 'parent', 'Dishes', '', 'cooking', 'medium', 'kid', 0, 5,
                  'open', 1, 1),
                 ('bins', 'family', 'parent', 'Bins', '', 'cleaning', 'low', NULL, 0, 0,
                  'open', 2, 2);
      `);
      const tasks = database.sqlite.prepare("SELECT * FROM tasks ORDER BY id").all();

      migrate(database, fileOptions(migrationsFolder));

      // No connection made a task that was there before connections could.
      expect(database.sqlite.prepare("SELECT * FROM tasks ORDER BY id").all()).toEqual(
        tasks.map((task) => Object.assign({ owner_connection_id: null }, task)),
      );
      // A comment names its task and author, and goes with the task; a removed author's stays.
      database.sqlite.exec(`
        INSERT INTO task_comments (id, family_id, task_id, author_id, body, created_at)
          VALUES ('first', 'family', 'dishes', 'kid', 'On it', 3),
                 ('second', 'family', 'bins', 'kid', 'Me too', 4);
        UPDATE members SET removed_at = 5 WHERE id = 'kid';
        DELETE FROM tasks WHERE id = 'dishes';
      `);
      expect(database.sqlite.prepare("SELECT id, author_id FROM task_comments").all()).toEqual([
        { id: "second", author_id: "kid" },
      ]);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO task_comments (id, family_id, task_id, author_id, body, created_at)
            VALUES ('orphan', 'family', 'gone', 'parent', 'Hello', 6);
        `),
      ).toThrow(/FOREIGN KEY constraint failed/);
      database.sqlite.close();
    });

    it("keeps the members there are once reminder settings come, and holds a setting to its choices", async () => {
      const before = "0034_task_reminder_settings";
      const previousRelease = join(root, "before-task-reminder-settings");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange');
      `);
      const members = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM members ORDER BY id")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      // Later migrations add the pending email, which members without an email leave empty, and
      // the custom colour, which no member has picked yet.
      expect(database.sqlite.prepare("SELECT * FROM members ORDER BY id").all()).toEqual(
        members.map((member) => ({ ...member, pending_email: null, custom_colour: null })),
      );
      // No row means the defaults; a row is one per member, and only the allowed choices fit.
      expect(database.sqlite.prepare("SELECT * FROM task_reminder_settings").all()).toEqual([]);
      database.sqlite.exec(`
        INSERT INTO task_reminder_settings (family_id, member_id, day_minute, minutes_before, changed_at)
          VALUES ('family', 'kid', 450, 30, 1);
      `);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO task_reminder_settings (family_id, member_id, day_minute, minutes_before, changed_at)
            VALUES ('family', 'kid', 480, 60, 2);
        `),
      ).toThrow(/UNIQUE constraint failed/);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO task_reminder_settings (family_id, member_id, day_minute, minutes_before, changed_at)
            VALUES ('family', 'parent', 1440, 60, 2);
        `),
      ).toThrow(/CHECK constraint failed: task_reminder_settings_day_minute_check/);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO task_reminder_settings (family_id, member_id, day_minute, minutes_before, changed_at)
            VALUES ('family', 'parent', 480, 45, 2);
        `),
      ).toThrow(/CHECK constraint failed: task_reminder_settings_minutes_before_check/);
      database.sqlite.close();
    });

    it("keeps the events there are once calendar reminders come, and holds the rows to their choices", async () => {
      const before = "0038_calendar_reminders";
      const previousRelease = join(root, "before-calendar-reminders");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange');
        INSERT INTO calendar_events (id, family_id, owner_id, title, description, place, category,
            private, all_day, start_local, end_local, time_zone, starts_at_utc, ends_at_utc, created_at, updated_at)
          VALUES ('event', 'family', 'parent', 'Swimming', '', '', 'event', 0, 0,
            '2026-12-14T17:00', '2026-12-14T18:00', 'Europe/Warsaw', 1, 2, 0, 0);
      `);
      const events = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM calendar_events")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM calendar_events").all()).toEqual(
        events.map(withoutPlaceLink),
      );
      // No row means the defaults; None is null, and only the offered choices fit.
      expect(database.sqlite.prepare("SELECT * FROM calendar_reminder_settings").all()).toEqual([]);
      database.sqlite.exec(`
        INSERT INTO calendar_reminder_settings (family_id, member_id, timed_minutes_before,
            all_day_days_before, all_day_minute, birthday_days_before, birthday_minute, changed_at)
          VALUES ('family', 'kid', NULL, 2, 1200, 0, 480, 1);
      `);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO calendar_reminder_settings (family_id, member_id, timed_minutes_before,
              all_day_days_before, all_day_minute, birthday_days_before, birthday_minute, changed_at)
            VALUES ('family', 'parent', 45, 1, 1080, 0, 480, 1);
        `),
      ).toThrow(/CHECK constraint failed: calendar_reminder_settings_timed_check/);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO calendar_reminder_settings (family_id, member_id, timed_minutes_before,
              all_day_days_before, all_day_minute, birthday_days_before, birthday_minute, changed_at)
            VALUES ('family', 'parent', 60, 3, 1080, 0, 480, 1);
        `),
      ).toThrow(/CHECK constraint failed: calendar_reminder_settings_all_day_check/);
      // A member's own reminders go with their event.
      database.sqlite.exec(`
        INSERT INTO calendar_event_member_reminders (family_id, event_id, member_id, choices, changed_at)
          VALUES ('family', 'event', 'kid', '[{"minutesBefore":15}]', 1);
      `);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO calendar_event_member_reminders (family_id, event_id, member_id, choices, changed_at)
            VALUES ('family', 'event', 'kid', '[]', 2);
        `),
      ).toThrow(/UNIQUE constraint failed/);
      database.sqlite.exec("DELETE FROM calendar_events WHERE id = 'event'");
      expect(
        database.sqlite.prepare("SELECT * FROM calendar_event_member_reminders").all(),
      ).toEqual([]);
      database.sqlite.close();
    });

    it("keeps the events there are once calendar comments come, and deletes a row's comments with it", async () => {
      const before = "0039_calendar_comments";
      const previousRelease = join(root, "before-calendar-comments");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange');
        INSERT INTO calendar_events (id, family_id, owner_id, title, description, place, category,
            private, all_day, start_local, end_local, time_zone, repeat, starts_at_utc, ends_at_utc,
            created_at, updated_at)
          VALUES ('series', 'family', 'parent', 'Swimming', '', '', 'event', 0, 0,
            '2026-12-14T17:00', '2026-12-14T18:00', 'Europe/Warsaw',
            '{"unit":"week","interval":1,"weekdays":[1],"ends":{"kind":"never"}}', 1, 2, 0, 0);
        INSERT INTO calendar_events (id, family_id, owner_id, series_id, original_start, title,
            description, place, category, private, all_day, start_local, end_local, time_zone,
            starts_at_utc, ends_at_utc, created_at, updated_at)
          VALUES ('changed', 'family', 'parent', 'series', '2026-12-21T17:00', 'Swimming', '', '',
            'event', 0, 0, '2026-12-21T18:00', '2026-12-21T19:00', 'Europe/Warsaw', 3, 4, 0, 0);
      `);
      const events = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM calendar_events ORDER BY id")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM calendar_events ORDER BY id").all()).toEqual(
        events.map(withoutPlaceLink),
      );
      expect(database.sqlite.prepare("SELECT * FROM calendar_event_comments").all()).toEqual([]);
      database.sqlite.exec(`
        INSERT INTO calendar_event_comments (id, family_id, event_id, author_id, body, created_at)
          VALUES ('on-series', 'family', 'series', 'kid', 'See you <@parent>', 1),
                 ('on-changed', 'family', 'changed', 'parent', 'Later today', 2);
      `);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO calendar_event_comments (id, family_id, event_id, author_id, body, created_at)
            VALUES ('nowhere', 'family', 'missing', 'kid', 'Hello', 3);
        `),
      ).toThrow(/FOREIGN KEY constraint failed/);
      // A changed occurrence's comments go with its row, and the series' with the series.
      database.sqlite.exec("DELETE FROM calendar_events WHERE id = 'changed'");
      expect(database.sqlite.prepare("SELECT id FROM calendar_event_comments").all()).toEqual([
        { id: "on-series" },
      ]);
      database.sqlite.exec("DELETE FROM calendar_events WHERE id = 'series'");
      expect(database.sqlite.prepare("SELECT * FROM calendar_event_comments").all()).toEqual([]);
      database.sqlite.close();
    });

    it("keeps the events there are once feed links come, and holds each member to one link of a hash", async () => {
      const before = "0040_calendar_feed_links";
      const previousRelease = join(root, "before-calendar-feed-links");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange');
        INSERT INTO calendar_events (id, family_id, owner_id, title, description, place, category,
            private, all_day, start_local, end_local, time_zone, starts_at_utc, ends_at_utc, created_at, updated_at)
          VALUES ('event', 'family', 'parent', 'Swimming', '', '', 'event', 0, 0,
            '2026-12-14T17:00', '2026-12-14T18:00', 'Europe/Warsaw', 1, 2, 0, 0);
      `);
      const events = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM calendar_events")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM calendar_events").all()).toEqual(
        events.map(withoutPlaceLink),
      );
      expect(database.sqlite.prepare("SELECT * FROM calendar_feed_links").all()).toEqual([]);
      const insertLink = database.sqlite.prepare(
        `INSERT INTO calendar_feed_links (id, family_id, member_id, secret_hash, only_taking_part, created_at)
           VALUES (?, 'family', ?, ?, 0, 1)`,
      );
      insertLink.run("abcdefghijkl", "kid", Buffer.alloc(32, 1));
      // One link a member: a new one replaces the row.
      expect(() => insertLink.run("mnopqrstuvwx", "kid", Buffer.alloc(32, 2))).toThrow(
        /UNIQUE constraint failed: calendar_feed_links.member_id/,
      );
      // Only a SHA-256 fits, never a secret kept by mistake.
      expect(() => insertLink.run("mnopqrstuvwx", "parent", Buffer.alloc(43, 2))).toThrow(
        /CHECK constraint failed: calendar_feed_links_secret_hash_check/,
      );
      expect(() => insertLink.run("mnopqrstuvwx", "nobody", Buffer.alloc(32, 2))).toThrow(
        /FOREIGN KEY constraint failed/,
      );
      database.sqlite.close();
    });

    it("keeps the chat's messages once replies, mentions, reactions and pins come", async () => {
      const before = "0042_chat_replies_reactions_pins";
      const previousRelease = join(root, "before-chat-replies");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange');
        INSERT INTO chat_conversations (id, family_id, kind, created_at, updated_at)
          VALUES ('general', 'family', 'general', 0, 0);
        INSERT INTO chat_messages (id, family_id, conversation_id, author_id, text, created_at)
          VALUES ('hello', 'family', 'general', 'parent', 'Hello', 1);
      `);
      const messages = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM chat_messages")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM chat_messages").all()).toEqual(
        messages.map((message) => ({
          ...message,
          reply_to_id: null,
          link_module: null,
          link_item_id: null,
          posted_by_module: null,
        })),
      );
      database.sqlite.exec(`
        INSERT INTO chat_messages (id, family_id, conversation_id, author_id, text, created_at, reply_to_id)
          VALUES ('reply', 'family', 'general', 'kid', 'Hi <@parent>', 2, 'hello');
        INSERT INTO chat_message_mentions (family_id, conversation_id, message_id, member_id)
          VALUES ('family', 'general', 'reply', 'parent');
        INSERT INTO chat_message_reactions (family_id, conversation_id, message_id, member_id, emoji, created_at)
          VALUES ('family', 'general', 'hello', 'kid', '👍', 3), ('family', 'general', 'hello', 'kid', '❤️', 3);
        INSERT INTO chat_message_pins (family_id, conversation_id, message_id, pinned_by, pinned_at)
          VALUES ('family', 'general', 'hello', 'kid', 4);
      `);
      // A member gives each emoji once, and a message is pinned once.
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO chat_message_reactions (family_id, conversation_id, message_id, member_id, emoji, created_at)
            VALUES ('family', 'general', 'hello', 'kid', '👍', 5);
        `),
      ).toThrow(/UNIQUE constraint failed/);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO chat_message_pins (family_id, conversation_id, message_id, pinned_by, pinned_at)
            VALUES ('family', 'general', 'hello', 'parent', 5);
        `),
      ).toThrow(/UNIQUE constraint failed/);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO chat_messages (id, family_id, conversation_id, author_id, text, created_at, reply_to_id)
            VALUES ('lost', 'family', 'general', 'kid', 'Hm', 6, 'missing');
        `),
      ).toThrow(/FOREIGN KEY constraint failed/);
      // A message gone for good leaves its replies pointing at nothing.
      database.sqlite.exec(`
        DELETE FROM chat_message_reactions; DELETE FROM chat_message_pins;
        DELETE FROM chat_messages WHERE id = 'hello';
      `);
      expect(
        database.sqlite.prepare("SELECT reply_to_id FROM chat_messages WHERE id = 'reply'").get(),
      ).toEqual({ reply_to_id: null });
      database.sqlite.close();
    });

    it("keeps the chat's messages once files come, and holds a message's files to their places", async () => {
      const before = "0044_chat_files";
      const previousRelease = join(root, "before-chat-files");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red');
        INSERT INTO chat_conversations (id, family_id, kind, created_at, updated_at)
          VALUES ('general', 'family', 'general', 0, 0);
        INSERT INTO chat_messages (id, family_id, conversation_id, author_id, text, created_at)
          VALUES ('hello', 'family', 'general', 'parent', 'Hello', 1);
      `);
      const messages = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM chat_messages")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM chat_messages").all()).toEqual(
        messages.map((message) => ({
          ...message,
          link_module: null,
          link_item_id: null,
          posted_by_module: null,
        })),
      );
      // A message may be files alone, with no text.
      database.sqlite.exec(`
        INSERT INTO files (id, family_id, name, media_type, size, owner_member_id, created_at)
          VALUES ('a', 'family', 'a.pdf', 'application/pdf', 10, 'parent', 2),
                 ('b', 'family', 'b.pdf', 'application/pdf', 20, 'parent', 2);
        INSERT INTO chat_messages (id, family_id, conversation_id, author_id, text, created_at)
          VALUES ('files', 'family', 'general', 'parent', '', 3);
        INSERT INTO chat_message_files (file_id, family_id, message_id, position, name, media_type, size, created_at)
          VALUES ('a', 'family', 'files', 0, 'a.pdf', 'application/pdf', 10, 3);
      `);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO chat_message_files (file_id, family_id, message_id, position, name, media_type, size, created_at)
            VALUES ('b', 'family', 'files', 0, 'b.pdf', 'application/pdf', 20, 3);
        `),
      ).toThrow(/UNIQUE constraint failed/);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO chat_message_files (file_id, family_id, message_id, position, name, media_type, size, created_at)
            VALUES ('b', 'family', 'files', 10, 'b.pdf', 'application/pdf', 20, 3);
        `),
      ).toThrow(/CHECK constraint failed/);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO chat_message_files (file_id, family_id, message_id, position, name, media_type, size, created_at)
            VALUES ('missing', 'family', 'files', 1, 'c.pdf', 'application/pdf', 20, 3);
        `),
      ).toThrow(/FOREIGN KEY constraint failed/);
      database.sqlite.close();
    });

    it("keeps the chat's messages, with no link, once links come", async () => {
      const before = "0050_chat_message_links";
      const previousRelease = join(root, "before-chat-message-links");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red');
        INSERT INTO chat_conversations (id, family_id, kind, created_at, updated_at)
          VALUES ('general', 'family', 'general', 0, 0);
        INSERT INTO chat_messages (id, family_id, conversation_id, author_id, text, created_at)
          VALUES ('hello', 'family', 'general', 'parent', 'Hello', 1);
      `);
      const messages = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM chat_messages")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM chat_messages").all()).toEqual(
        messages.map((message) => ({
          ...message,
          link_module: null,
          link_item_id: null,
          posted_by_module: null,
        })),
      );
      // A message may be a link alone, with no text.
      database.sqlite.exec(`
        INSERT INTO chat_messages (id, family_id, conversation_id, author_id, text, created_at, link_module, link_item_id)
          VALUES ('link', 'family', 'general', 'parent', '', 2, 'notes', 'note-1');
      `);
      expect(
        database.sqlite
          .prepare("SELECT link_module, link_item_id FROM chat_messages WHERE id = 'link'")
          .get(),
      ).toEqual({ link_module: "notes", link_item_id: "note-1" });
      database.sqlite.close();
    });

    it("marks the check-ins posted to General so far, by their link to a place", async () => {
      const before = "20261226134534_chat_posted_by_module";
      const previousRelease = join(root, "before-chat-posted-by-module");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('parent', 'family', 'ola', 'Ola', 'parent', 1, 0, 'red');
        INSERT INTO chat_conversations (id, family_id, kind, name, created_by, created_at, updated_at)
          VALUES ('general', 'family', 'general', NULL, NULL, 0, 0),
                 ('room', 'family', 'family-room', 'Holidays', 'parent', 0, 0);
        INSERT INTO chat_messages (id, family_id, conversation_id, author_id, text, created_at, link_module, link_item_id)
          VALUES ('check-in', 'family', 'general', 'parent', 'I''m home · At Home', 1, 'location', 'home'),
                 ('place-in-room', 'family', 'room', 'parent', 'Here', 2, 'location', 'home'),
                 ('note', 'family', 'general', 'parent', 'Look', 3, 'notes', 'note-1'),
                 ('plain', 'family', 'general', 'parent', 'Hello', 4, NULL, NULL);
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite
          .prepare("SELECT id, posted_by_module FROM chat_messages WHERE posted_by_module NOT NULL")
          .all(),
      ).toEqual([{ id: "check-in", posted_by_module: "location" }]);
      database.sqlite.close();
    });

    it("moves the reward permissions, notifications and switch to the rewards module", async () => {
      const before = "0046_rewards_module";
      const previousRelease = join(root, "before-rewards-module");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0), ('other', 0), ('kept', 0);
        INSERT INTO member_module_permissions (family_id, member_id, module_key, permission, changed_at, changed_by_member_id)
          VALUES ('family', 'child', 'tasks', 'edit', 5, 'parent'),
                 ('family', 'child', 'notes', 'none', 6, 'parent');
        INSERT INTO notification_type_settings (family_id, member_id, type, in_app, push, changed_at)
          VALUES ('family', 'parent', 'tasks.reward-purchase-waiting', 1, 0, 7),
                 ('family', 'child', 'tasks.purchase-given', 0, 0, 8),
                 ('family', 'child', 'tasks.purchase-turned-down', 1, 0, 9),
                 ('family', 'child', 'tasks.task-given', 0, 1, 10);
        INSERT INTO notifications (id, family_id, member_id, type, module_key, item_id, namespace, title_key, body_key, params, link, created_at)
          VALUES ('waiting', 'family', 'parent', 'tasks.reward-purchase-waiting', 'tasks', 'p1', 'tasks',
                  'notifications.rewardPurchaseWaiting.title', 'notifications.rewardPurchaseWaiting.body', '{"points":5}', '/tasks/rewards', 11),
                 ('given', 'family', 'child', 'tasks.purchase-given', 'tasks', 'p2', 'tasks',
                  'notifications.purchaseGiven.title', NULL, '{}', '/tasks/rewards?purchase=p2', 12),
                 ('turned-down', 'family', 'child', 'tasks.purchase-turned-down', 'tasks', 'p3', 'tasks',
                  'notifications.purchaseTurnedDown.title', NULL, '{}', '/tasks/points/child', 13),
                 ('task', 'family', 'child', 'tasks.task-given', 'tasks', 't1', 'tasks',
                  'notifications.taskGiven.title', NULL, '{}', '/tasks/t1', 14);
        INSERT INTO module_switches (family_id, module_key, switched_on, changed_at, changed_by_member_id)
          VALUES ('family', 'tasks', 0, 15, 'admin'),
                 ('other', 'tasks', 1, 16, 'admin'),
                 ('kept', 'tasks', 0, 17, 'admin'),
                 ('kept', 'rewards', 1, 18, 'admin');
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite
          .prepare(
            "SELECT * FROM member_module_permissions ORDER BY family_id, member_id, module_key",
          )
          .all(),
      ).toEqual([
        {
          family_id: "family",
          member_id: "child",
          module_key: "notes",
          permission: "none",
          changed_at: 6,
          changed_by_member_id: "parent",
        },
        {
          family_id: "family",
          member_id: "child",
          module_key: "rewards",
          permission: "edit",
          changed_at: 5,
          changed_by_member_id: "parent",
        },
        {
          family_id: "family",
          member_id: "child",
          module_key: "tasks",
          permission: "edit",
          changed_at: 5,
          changed_by_member_id: "parent",
        },
      ]);
      expect(
        database.sqlite
          .prepare(
            "SELECT member_id, type, in_app, push, changed_at FROM notification_type_settings ORDER BY changed_at",
          )
          .all(),
      ).toEqual([
        {
          member_id: "parent",
          type: "rewards.reward-purchase-waiting",
          in_app: 1,
          push: 0,
          changed_at: 7,
        },
        { member_id: "child", type: "rewards.purchase-given", in_app: 0, push: 0, changed_at: 8 },
        {
          member_id: "child",
          type: "rewards.purchase-turned-down",
          in_app: 1,
          push: 0,
          changed_at: 9,
        },
        { member_id: "child", type: "tasks.task-given", in_app: 0, push: 1, changed_at: 10 },
      ]);
      expect(
        database.sqlite
          .prepare(
            "SELECT id, type, module_key, item_id, namespace, title_key, body_key, params, link FROM notifications ORDER BY created_at",
          )
          .all(),
      ).toEqual([
        {
          id: "waiting",
          type: "rewards.reward-purchase-waiting",
          module_key: "rewards",
          item_id: "p1",
          namespace: "rewards",
          title_key: "notifications.rewardPurchaseWaiting.title",
          body_key: "notifications.rewardPurchaseWaiting.body",
          params: '{"points":5}',
          link: "/rewards",
        },
        {
          id: "given",
          type: "rewards.purchase-given",
          module_key: "rewards",
          item_id: "p2",
          namespace: "rewards",
          title_key: "notifications.purchaseGiven.title",
          body_key: null,
          params: "{}",
          link: "/rewards?purchase=p2",
        },
        {
          id: "turned-down",
          type: "rewards.purchase-turned-down",
          module_key: "rewards",
          item_id: "p3",
          namespace: "rewards",
          title_key: "notifications.purchaseTurnedDown.title",
          body_key: null,
          params: "{}",
          link: "/rewards/points/child",
        },
        {
          id: "task",
          type: "tasks.task-given",
          module_key: "tasks",
          item_id: "t1",
          namespace: "tasks",
          title_key: "notifications.taskGiven.title",
          body_key: null,
          params: "{}",
          link: "/tasks/t1",
        },
      ]);
      expect(
        database.sqlite
          .prepare("SELECT * FROM module_switches ORDER BY family_id, module_key")
          .all(),
      ).toEqual([
        {
          family_id: "family",
          module_key: "rewards",
          switched_on: 0,
          changed_at: 15,
          changed_by_member_id: "admin",
        },
        {
          family_id: "family",
          module_key: "tasks",
          switched_on: 0,
          changed_at: 15,
          changed_by_member_id: "admin",
        },
        {
          family_id: "kept",
          module_key: "rewards",
          switched_on: 1,
          changed_at: 18,
          changed_by_member_id: "admin",
        },
        {
          family_id: "kept",
          module_key: "tasks",
          switched_on: 0,
          changed_at: 17,
          changed_by_member_id: "admin",
        },
        {
          family_id: "other",
          module_key: "tasks",
          switched_on: 1,
          changed_at: 16,
          changed_by_member_id: "admin",
        },
      ]);
      database.sqlite.close();
    });

    it("keeps the sessions as browser sessions once the app's sign-in comes", async () => {
      const before = "0047_app_sign_in";
      const previousRelease = join(root, "before-app-sign-in");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('member', 'family', 'ola', 'Ola', 'parent', 0, 0, 'red');
        INSERT INTO sessions (id, family_id, member_id, token_hash, created_at, last_used_at,
          recent_sign_in_at, shared_device, user_agent, ip)
          VALUES ('shared', 'family', 'member', x'01', 1, 2, 1, 1, 'Firefox', '10.0.0.1');
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite.prepare("SELECT id, shared_device, client, user_agent FROM sessions").all(),
      ).toEqual([{ id: "shared", shared_device: 1, client: "browser", user_agent: "Firefox" }]);
      // An app's session is always on the member's own device (0008).
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO sessions (id, family_id, member_id, token_hash, created_at, last_used_at,
            recent_sign_in_at, shared_device, client)
            VALUES ('app', 'family', 'member', x'02', 3, 3, 3, 1, 'app');
        `),
      ).toThrow(/CHECK constraint failed/);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO app_sign_in_codes (id, family_id, member_id, code_hash, code_challenge,
            redirect_uri, created_at, expires_at, session_id)
            VALUES ('code', 'family', 'member', x'03', 'challenge', 'https://app.example.test/sign-in',
              4, 5, 'shared');
        `),
      ).not.toThrow();
      database.sqlite.exec("DELETE FROM sessions WHERE id = 'shared'");
      expect(database.sqlite.prepare("SELECT session_id FROM app_sign_in_codes").all()).toEqual([
        { session_id: null },
      ]);
      database.sqlite.close();
    });

    it("keeps the push subscriptions as a browser's once the app's push comes", async () => {
      const before = "0048_push_subscription_kind";
      const previousRelease = join(root, "before-push-subscription-kind");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO push_subscriptions (id, family_id, member_id, session_id, endpoint, p256dh,
          auth, created_at, last_sent_at)
          VALUES ('phone', 'family', 'member', 'session', 'https://fcm.googleapis.com/fcm/send/a',
            x'04', x'05', 1, 2);
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite
          .prepare("SELECT id, session_id, kind, endpoint, last_sent_at FROM push_subscriptions")
          .all(),
      ).toEqual([
        {
          id: "phone",
          session_id: "session",
          kind: "browser",
          endpoint: "https://fcm.googleapis.com/fcm/send/a",
          last_sent_at: 2,
        },
      ]);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO push_subscriptions (id, family_id, member_id, session_id, kind, endpoint,
            p256dh, auth, created_at)
            VALUES ('app', 'family', 'member', 'app-session', 'mobile-app',
              'https://ntfy.sh/up-abc', x'04', x'05', 3);
        `),
      ).not.toThrow();
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO push_subscriptions (id, family_id, member_id, session_id, kind, endpoint,
            p256dh, auth, created_at)
            VALUES ('other', 'family', 'member', 'other-session', 'app',
              'https://ntfy.sh/up-def', x'04', x'05', 4);
        `),
      ).toThrow(/CHECK constraint failed/);
      database.sqlite.close();
    });

    it("moves the emails there are to pending once confirmed emails come, and trusts Google's", async () => {
      const before = "0053_confirmed_email";
      const previousRelease = join(root, "before-confirmed-email");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour, email)
          VALUES ('mum', 'family', 'mum', 'Mum', 'parent', 1, 0, 'red', 'mum@example.com'),
                 ('kid', 'family', 'kid', 'Kid', 'child', 0, 0, 'orange', NULL);
        INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id, client_secret_sealed,
          enabled, created_at, updated_at)
          VALUES ('google', 'family', 'google', 'Google', 'https://accounts.google.com', 'g', x'00', 1, 0, 0),
                 ('oidc', 'family', 'oidc', 'Company', 'https://id.example.org', 'o', x'00', 1, 0, 0);
        INSERT INTO sso_links (id, family_id, member_id, provider_id, issuer, subject, email, created_at)
          VALUES ('google-link', 'family', 'mum', 'google', 'https://accounts.google.com', 'g1', 'mum@gmail.com', 1),
                 ('google-no-email', 'family', 'kid', 'google', 'https://accounts.google.com', 'g2', NULL, 1),
                 ('oidc-link', 'family', 'mum', 'oidc', 'https://id.example.org', 'o1', 'mum@example.org', 1);
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite.prepare("SELECT id, email, pending_email FROM members ORDER BY id").all(),
      ).toEqual([
        { id: "kid", email: null, pending_email: null },
        { id: "mum", email: null, pending_email: "mum@example.com" },
      ]);
      expect(
        database.sqlite
          .prepare("SELECT id, email, email_verified FROM sso_links ORDER BY id")
          .all(),
      ).toEqual([
        { id: "google-link", email: "mum@gmail.com", email_verified: 1 },
        { id: "google-no-email", email: null, email_verified: 0 },
        { id: "oidc-link", email: "mum@example.org", email_verified: 0 },
      ]);
      expect(database.sqlite.prepare("SELECT * FROM email_confirmations").all()).toEqual([]);
      // A pending email is never unique: two members may wait for the same one.
      expect(() =>
        database.sqlite.exec(
          "UPDATE members SET pending_email = 'mum@example.com' WHERE id = 'kid'",
        ),
      ).not.toThrow();
      database.sqlite.close();
    });

    it("keeps each stored notification type setting with email off once email comes", async () => {
      const before = "0054_notification_email";
      const previousRelease = join(root, "before-notification-email");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO notification_type_settings (family_id, member_id, type, in_app, push, changed_at)
          VALUES ('family', 'mum', 'admin-reset', 0, 1, 1),
                 ('family', 'kid', 'chat.room-message', 1, 0, 2);
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite
          .prepare(
            "SELECT member_id, type, in_app, push, email FROM notification_type_settings ORDER BY member_id",
          )
          .all(),
      ).toEqual([
        { member_id: "kid", type: "chat.room-message", in_app: 1, push: 0, email: 0 },
        { member_id: "mum", type: "admin-reset", in_app: 0, push: 1, email: 0 },
      ]);
      database.sqlite.close();
    });

    it("keeps a release check answered before the tag was kept, without a tag", async () => {
      const before = "0055_release_check_tag";
      const previousRelease = join(root, "before-release-check-tag");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO release_checks (family_id, latest_version, checked_at)
          VALUES ('family', '1.3.0', 1);
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite.prepare("SELECT latest_version, latest_tag FROM release_checks").all(),
      ).toEqual([{ latest_version: "1.3.0", latest_tag: null }]);
      database.sqlite.close();
    });

    it("keeps the sign-in providers and their links once Facebook and Microsoft come", async () => {
      const before = "0056_sso_facebook_microsoft";
      const previousRelease = join(root, "before-sso-facebook-microsoft");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('mum', 'family', 'mum', 'Mum', 'parent', 1, 0, 'red');
        INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id, client_secret_sealed,
          enabled, created_at, updated_at)
          VALUES ('google', 'family', 'google', 'Google', 'https://accounts.google.com', 'g', x'00', 1, 0, 0);
        INSERT INTO sso_links (id, family_id, member_id, provider_id, issuer, subject, email, created_at)
          VALUES ('google-link', 'family', 'mum', 'google', 'https://accounts.google.com', 'g1', 'mum@gmail.com', 1);
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite.prepare("SELECT id, kind, issuer, client_id FROM sso_providers").all(),
      ).toEqual([
        { id: "google", kind: "google", issuer: "https://accounts.google.com", client_id: "g" },
      ]);
      expect(database.sqlite.prepare("SELECT id, provider_id FROM sso_links").all()).toEqual([
        { id: "google-link", provider_id: "google" },
      ]);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id, client_secret_sealed,
            enabled, created_at, updated_at)
            VALUES ('facebook', 'family', 'facebook', 'Facebook', 'https://www.facebook.com', 'f', x'00', 1, 0, 0),
                   ('microsoft', 'family', 'microsoft', 'Microsoft',
                     'https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0', 'm', x'00', 1, 0, 0);
        `),
      ).not.toThrow();
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id, client_secret_sealed,
            enabled, created_at, updated_at)
            VALUES ('apple', 'family', 'apple', 'Apple', 'https://appleid.apple.com', 'a', x'00', 1, 0, 0);
        `),
      ).toThrow(/CHECK constraint failed/);
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id, client_secret_sealed,
            enabled, created_at, updated_at)
            VALUES ('again', 'family', 'oidc', 'Again', 'https://accounts.google.com', 'x', x'00', 1, 0, 0);
        `),
      ).toThrow(/UNIQUE constraint failed/);
      database.sqlite.close();
    });

    it("keeps a release check answered before betas could count, with betas off", async () => {
      const before = "0057_release_check_include_betas";
      const previousRelease = join(root, "before-release-check-include-betas");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO release_checks (family_id, latest_version, latest_tag, checked_at)
          VALUES ('family', '1.3.0', 'v1.3.0', 1);
      `);

      migrate(database, fileOptions(migrationsFolder));

      expect(
        database.sqlite.prepare("SELECT latest_version, include_betas FROM release_checks").all(),
      ).toEqual([{ latest_version: "1.3.0", include_betas: 0 }]);
      database.sqlite.close();
    });

    it("keeps members as they were, with no custom colour, and takes a #rrggbb one after", async () => {
      const before = "0058_member_custom_colour";
      const previousRelease = join(root, "before-member-custom-colour");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour,
            email, language, time_zone, birthday_day, birthday_month, birthday_year)
          VALUES ('anna', 'family', 'anna', 'Anna', 'parent', 1, 0, 'teal',
            'anna@example.com', 'pl', 'Europe/Warsaw', 14, 7, 1985);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour, removed_at)
          VALUES ('ola', 'family', 'removed:ola', 'Ola', 'child', 0, 0, 'pink', 5);
      `);
      const rows = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM members ORDER BY id")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM members ORDER BY id").all()).toEqual(
        rows.map((row) => ({ ...row, custom_colour: null })),
      );
      database.sqlite.exec(`UPDATE members SET custom_colour = '#1a2b3c' WHERE id = 'anna'`);
      expect(
        database.sqlite.prepare("SELECT id, colour, custom_colour FROM members ORDER BY id").all(),
      ).toEqual([
        { id: "anna", colour: "teal", custom_colour: "#1a2b3c" },
        { id: "ola", colour: "pink", custom_colour: null },
      ]);
      for (const customColour of ["#1A2B3C", "#1a2b3", "#1a2b3c4", "1a2b3c7", "black", ""]) {
        expect(() =>
          database.sqlite.exec(
            `UPDATE members SET custom_colour = '${customColour}' WHERE id = 'anna'`,
          ),
        ).toThrow(/CHECK constraint failed/);
      }
      // The colour stays one of the eight, which an app released before custom colours reads.
      expect(() =>
        database.sqlite.exec(`UPDATE members SET colour = '#1a2b3c' WHERE id = 'anna'`),
      ).toThrow(/CHECK constraint failed/);
      database.sqlite.close();
    });

    it("keeps the sign-in providers, their links and open flows once Apple comes", async () => {
      const before = "0059_apple_sign_in";
      const previousRelease = join(root, "before-apple-sign-in");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, fileOptions(previousRelease));
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour)
          VALUES ('mum', 'family', 'mum', 'Mum', 'parent', 1, 0, 'red');
        INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id, client_secret_sealed,
          enabled, created_at, updated_at)
          VALUES ('google', 'family', 'google', 'Google', 'https://accounts.google.com', 'g', x'00', 1, 0, 0);
        INSERT INTO sso_links (id, family_id, member_id, provider_id, issuer, subject, email, created_at)
          VALUES ('google-link', 'family', 'mum', 'google', 'https://accounts.google.com', 'g1', 'mum@gmail.com', 1);
        INSERT INTO sso_flows (id, family_id, flow_token_hash, purpose, provider_id, member_id,
          code_verifier_sealed, nonce, state, shared_device, expires_at)
          VALUES ('flow', 'family', x'01', 'link', 'google', 'mum', x'02', 'n', 's', 0, 600000);
      `);
      const providers = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM sso_providers")
        .all();
      const flows = database.sqlite
        .prepare<[], Record<string, unknown>>("SELECT * FROM sso_flows")
        .all();

      migrate(database, fileOptions(migrationsFolder));

      expect(database.sqlite.prepare("SELECT * FROM sso_providers").all()).toEqual(
        providers.map((row) => ({ ...row, apple_team_id: null, apple_key_id: null })),
      );
      expect(database.sqlite.prepare("SELECT id, provider_id FROM sso_links").all()).toEqual([
        { id: "google-link", provider_id: "google" },
      ]);
      expect(database.sqlite.prepare("SELECT * FROM sso_flows").all()).toEqual(
        flows.map((row) => ({ ...row, posted_callback_sealed: null, posted_reference_hash: null })),
      );
      expect(() =>
        database.sqlite.exec(`
          INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id, client_secret_sealed,
            apple_team_id, apple_key_id, enabled, created_at, updated_at)
            VALUES ('apple', 'family', 'apple', 'Apple', 'https://appleid.apple.com', 'a', x'00',
              'TEAM123456', 'KEY1234567', 1, 0, 0);
          UPDATE sso_flows SET posted_callback_sealed = x'03', posted_reference_hash = x'04';
        `),
      ).not.toThrow();
      for (const [kind, teamId, keyId] of [
        ["apple", null, "KEY1234567"],
        ["apple", "TEAM123456", null],
        ["oidc", "TEAM123456", "KEY1234567"],
      ] as const) {
        expect(() =>
          database.sqlite
            .prepare(
              `INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id,
                client_secret_sealed, apple_team_id, apple_key_id, enabled, created_at, updated_at)
                VALUES ('bad', 'family', ?, 'Bad', 'https://id.example.org', 'b', x'00', ?, ?, 1, 0, 0)`,
            )
            .run(kind, teamId, keyId),
        ).toThrow(/CHECK constraint failed/);
      }
      expect(() =>
        database.sqlite.exec(`UPDATE sso_flows SET posted_reference_hash = NULL`),
      ).toThrow(/CHECK constraint failed/);
      expect(
        database.sqlite.prepare("SELECT id FROM sso_flows WHERE provider_id = 'google'").all(),
      ).toEqual([{ id: "flow" }]);
      database.sqlite.close();
    });

    it("prepares the real database for the server", () => {
      const database = prepareDatabase(paths, { migrationsFolder, logger });
      expect(tables(database)).toContain("families");
      expect(database.sqlite.pragma("journal_mode", { simple: true })).toBe("wal");
      database.sqlite.close();
    });
  });
});
