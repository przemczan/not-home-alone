PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_sso_providers` (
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
	CONSTRAINT "sso_providers_kind_check" CHECK("__new_sso_providers"."kind" IN ('google', 'github', 'facebook', 'microsoft', 'oidc'))
);
--> statement-breakpoint
INSERT INTO `__new_sso_providers`("id", "family_id", "kind", "name", "issuer", "client_id", "client_secret_sealed", "enabled", "created_at", "updated_at") SELECT "id", "family_id", "kind", "name", "issuer", "client_id", "client_secret_sealed", "enabled", "created_at", "updated_at" FROM `sso_providers`;--> statement-breakpoint
DROP TABLE `sso_providers`;--> statement-breakpoint
ALTER TABLE `__new_sso_providers` RENAME TO `sso_providers`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `sso_providers_family_issuer_unique` ON `sso_providers` (`family_id`,`issuer`);