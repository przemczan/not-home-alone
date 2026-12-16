CREATE TABLE `google_sign_in_nonces` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`nonce_hash` blob NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `google_sign_in_nonces_nonce_hash_unique` ON `google_sign_in_nonces` (`nonce_hash`);--> statement-breakpoint
CREATE INDEX `google_sign_in_nonces_family_expires_idx` ON `google_sign_in_nonces` (`family_id`,`expires_at`);