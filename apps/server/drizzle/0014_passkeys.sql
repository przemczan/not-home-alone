CREATE TABLE `webauthn_challenges` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text,
	`session_id` text,
	`setup_link_id` text,
	`invitation_id` text,
	`purpose` text NOT NULL,
	`challenge` text NOT NULL,
	`user_handle` blob,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`setup_link_id`) REFERENCES `setup_links`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invitation_id`) REFERENCES `invitations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "webauthn_challenges_purpose_check" CHECK("webauthn_challenges"."purpose" IN ('register', 'sign-in', 'second-factor', 'confirm', 'setup', 'join'))
);
--> statement-breakpoint
CREATE INDEX `webauthn_challenges_family_expires_idx` ON `webauthn_challenges` (`family_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `webauthn_challenges_family_member_idx` ON `webauthn_challenges` (`family_id`,`member_id`);--> statement-breakpoint
ALTER TABLE `members` ADD `webauthn_user_id` blob;--> statement-breakpoint
CREATE UNIQUE INDEX `members_webauthn_user_id_unique` ON `members` (`webauthn_user_id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_second_factors` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`secret_sealed` blob,
	`last_used_step` integer,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	`credential_id` text,
	`public_key` blob,
	`sign_count` integer,
	`transports` text,
	`aaguid` text,
	`backed_up` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "second_factors_kind_check" CHECK("__new_second_factors"."kind" IN ('totp', 'passkey')),
	CONSTRAINT "second_factors_totp_secret_check" CHECK("__new_second_factors"."kind" <> 'totp' OR "__new_second_factors"."secret_sealed" IS NOT NULL),
	CONSTRAINT "second_factors_passkey_check" CHECK("__new_second_factors"."kind" <> 'passkey' OR ("__new_second_factors"."credential_id" IS NOT NULL AND "__new_second_factors"."public_key" IS NOT NULL AND "__new_second_factors"."sign_count" IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO `__new_second_factors`("id", "family_id", "member_id", "kind", "name", "secret_sealed", "last_used_step", "created_at", "last_used_at") SELECT "id", "family_id", "member_id", "kind", "name", "secret_sealed", "last_used_step", "created_at", "last_used_at" FROM `second_factors`;--> statement-breakpoint
DROP TABLE `second_factors`;--> statement-breakpoint
ALTER TABLE `__new_second_factors` RENAME TO `second_factors`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `second_factors_credential_id_unique` ON `second_factors` (`credential_id`);--> statement-breakpoint
CREATE INDEX `second_factors_family_member_idx` ON `second_factors` (`family_id`,`member_id`);