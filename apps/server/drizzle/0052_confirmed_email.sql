CREATE TABLE `email_confirmations` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`email` text NOT NULL,
	`token_hash` blob NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_confirmations_token_hash_unique` ON `email_confirmations` (`token_hash`);--> statement-breakpoint
CREATE INDEX `email_confirmations_family_member_idx` ON `email_confirmations` (`family_id`,`member_id`);--> statement-breakpoint
ALTER TABLE `members` ADD `pending_email` text;--> statement-breakpoint
ALTER TABLE `sso_links` ADD `email_verified` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- docs/accounts-and-access/decisions/0027-confirmed-email.md: an email stored before confirmation counts as unconfirmed.
UPDATE `members` SET `pending_email` = `email`, `email` = NULL WHERE `email` IS NOT NULL;--> statement-breakpoint
-- Google verifies every account's email.
UPDATE `sso_links` SET `email_verified` = 1 WHERE `email` IS NOT NULL AND `provider_id` IN (SELECT `id` FROM `sso_providers` WHERE `kind` = 'google');
