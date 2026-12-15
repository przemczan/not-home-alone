CREATE TABLE `app_sign_in_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`code_hash` blob NOT NULL,
	`code_challenge` text NOT NULL,
	`redirect_uri` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`session_id` text,
	`ip` text,
	`user_agent` text,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `app_sign_in_codes_code_hash_unique` ON `app_sign_in_codes` (`code_hash`);--> statement-breakpoint
CREATE INDEX `app_sign_in_codes_family_expires_idx` ON `app_sign_in_codes` (`family_id`,`expires_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`token_hash` blob NOT NULL,
	`created_at` integer NOT NULL,
	`last_used_at` integer NOT NULL,
	`recent_sign_in_at` integer NOT NULL,
	`shared_device` integer DEFAULT false NOT NULL,
	`client` text DEFAULT 'browser' NOT NULL,
	`user_agent` text,
	`ip` text,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sessions_client_check" CHECK("__new_sessions"."client" IN ('browser', 'app')),
	CONSTRAINT "sessions_app_own_device_check" CHECK("__new_sessions"."client" = 'browser' OR "__new_sessions"."shared_device" = 0)
);
--> statement-breakpoint
INSERT INTO `__new_sessions`("id", "family_id", "member_id", "token_hash", "created_at", "last_used_at", "recent_sign_in_at", "shared_device", "client", "user_agent", "ip") SELECT "id", "family_id", "member_id", "token_hash", "created_at", "last_used_at", "recent_sign_in_at", "shared_device", 'browser', "user_agent", "ip" FROM `sessions`;--> statement-breakpoint
DROP TABLE `sessions`;--> statement-breakpoint
ALTER TABLE `__new_sessions` RENAME TO `sessions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_family_member_idx` ON `sessions` (`family_id`,`member_id`);