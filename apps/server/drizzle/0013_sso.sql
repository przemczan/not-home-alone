CREATE TABLE `sso_flows` (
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
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`provider_id`) REFERENCES `sso_providers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invitation_id`) REFERENCES `invitations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sso_flows_purpose_check" CHECK("sso_flows"."purpose" IN ('sign-in', 'link', 'confirm', 'join')),
	CONSTRAINT "sso_flows_member_check" CHECK(("sso_flows"."purpose" IN ('link', 'confirm')) = ("sso_flows"."member_id" IS NOT NULL)),
	CONSTRAINT "sso_flows_join_check" CHECK(("sso_flows"."purpose" = 'join') = ("sso_flows"."invitation_id" IS NOT NULL AND "sso_flows"."join_username" IS NOT NULL AND "sso_flows"."join_display_name" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sso_flows_flow_token_hash_unique` ON `sso_flows` (`flow_token_hash`);--> statement-breakpoint
CREATE INDEX `sso_flows_family_expires_idx` ON `sso_flows` (`family_id`,`expires_at`);--> statement-breakpoint
CREATE TABLE `sso_links` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`issuer` text NOT NULL,
	`subject` text NOT NULL,
	`email` text,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`provider_id`) REFERENCES `sso_providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sso_links_issuer_subject_unique` ON `sso_links` (`issuer`,`subject`);--> statement-breakpoint
CREATE INDEX `sso_links_family_member_idx` ON `sso_links` (`family_id`,`member_id`);--> statement-breakpoint
CREATE INDEX `sso_links_family_provider_idx` ON `sso_links` (`family_id`,`provider_id`);--> statement-breakpoint
CREATE TABLE `sso_providers` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`issuer` text NOT NULL,
	`client_id` text NOT NULL,
	`client_secret_sealed` blob NOT NULL,
	`enabled` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sso_providers_kind_check" CHECK("sso_providers"."kind" IN ('google', 'github', 'oidc'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sso_providers_family_issuer_unique` ON `sso_providers` (`family_id`,`issuer`);--> statement-breakpoint
ALTER TABLE `sign_in_challenges` ADD `sso_provider_id` text;