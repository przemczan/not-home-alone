PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_sso_providers` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`issuer` text NOT NULL,
	`client_id` text NOT NULL,
	`client_secret_sealed` blob NOT NULL,
	`apple_team_id` text,
	`apple_key_id` text,
	`enabled` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sso_providers_kind_check" CHECK("__new_sso_providers"."kind" IN ('google', 'github', 'facebook', 'microsoft', 'apple', 'oidc')),
	CONSTRAINT "sso_providers_apple_key_check" CHECK(("__new_sso_providers"."kind" = 'apple') = ("__new_sso_providers"."apple_team_id" IS NOT NULL) AND ("__new_sso_providers"."kind" = 'apple') = ("__new_sso_providers"."apple_key_id" IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO `__new_sso_providers`("id", "family_id", "kind", "name", "issuer", "client_id", "client_secret_sealed", "apple_team_id", "apple_key_id", "enabled", "created_at", "updated_at") SELECT "id", "family_id", "kind", "name", "issuer", "client_id", "client_secret_sealed", NULL, NULL, "enabled", "created_at", "updated_at" FROM `sso_providers`;--> statement-breakpoint
DROP TABLE `sso_providers`;--> statement-breakpoint
ALTER TABLE `__new_sso_providers` RENAME TO `sso_providers`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `sso_providers_family_issuer_unique` ON `sso_providers` (`family_id`,`issuer`);--> statement-breakpoint
CREATE TABLE `__new_sso_flows` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`flow_token_hash` blob NOT NULL,
	`purpose` text NOT NULL,
	`provider_id` text NOT NULL,
	`member_id` text,
	`session_id` text,
	`invitation_id` text,
	`join_username` text,
	`join_display_name` text,
	`code_verifier_sealed` blob NOT NULL,
	`nonce` text,
	`state` text NOT NULL,
	`shared_device` integer NOT NULL,
	`return_to` text,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`posted_callback_sealed` blob,
	`posted_reference_hash` blob,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`provider_id`) REFERENCES `sso_providers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invitation_id`) REFERENCES `invitations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sso_flows_purpose_check" CHECK("__new_sso_flows"."purpose" IN ('sign-in', 'link', 'confirm', 'join')),
	CONSTRAINT "sso_flows_member_check" CHECK(("__new_sso_flows"."purpose" IN ('link', 'confirm')) = ("__new_sso_flows"."member_id" IS NOT NULL)),
	CONSTRAINT "sso_flows_join_check" CHECK(("__new_sso_flows"."purpose" = 'join') = ("__new_sso_flows"."invitation_id" IS NOT NULL AND "__new_sso_flows"."join_username" IS NOT NULL AND "__new_sso_flows"."join_display_name" IS NOT NULL)),
	CONSTRAINT "sso_flows_posted_check" CHECK(("__new_sso_flows"."posted_callback_sealed" IS NULL) = ("__new_sso_flows"."posted_reference_hash" IS NULL))
);
--> statement-breakpoint
INSERT INTO `__new_sso_flows`("id", "family_id", "flow_token_hash", "purpose", "provider_id", "member_id", "session_id", "invitation_id", "join_username", "join_display_name", "code_verifier_sealed", "nonce", "state", "shared_device", "return_to", "expires_at", "used_at", "posted_callback_sealed", "posted_reference_hash") SELECT "id", "family_id", "flow_token_hash", "purpose", "provider_id", "member_id", "session_id", "invitation_id", "join_username", "join_display_name", "code_verifier_sealed", "nonce", "state", "shared_device", "return_to", "expires_at", "used_at", NULL, NULL FROM `sso_flows`;--> statement-breakpoint
DROP TABLE `sso_flows`;--> statement-breakpoint
ALTER TABLE `__new_sso_flows` RENAME TO `sso_flows`;--> statement-breakpoint
CREATE UNIQUE INDEX `sso_flows_flow_token_hash_unique` ON `sso_flows` (`flow_token_hash`);--> statement-breakpoint
CREATE INDEX `sso_flows_family_expires_idx` ON `sso_flows` (`family_id`,`expires_at`);