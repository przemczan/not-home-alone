CREATE TABLE `location_switch_notices` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`news` text NOT NULL,
	`reminders` integer NOT NULL,
	`integrations` integer NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_switch_upgrades` (
	`family_id` text PRIMARY KEY NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `location_sharing` ADD `on_since` integer;--> statement-breakpoint
ALTER TABLE `location_sharing` ADD `on_for_shares_only` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `location_sharing` ADD `connections_may_know_since` integer;--> statement-breakpoint
UPDATE `location_sharing` SET
  `on_since` = CASE WHEN `stopped` = 1 THEN NULL ELSE coalesce(`paused_until`, 0) END,
  `connections_without_sharing_to_ask` = CASE
    WHEN `connections_may_know_when_home` = 1 AND `connections_without_sharing_since` IS NULL THEN 1
    ELSE 0
  END;--> statement-breakpoint
INSERT INTO `location_switch_upgrades` (`family_id`) SELECT `id` FROM `families`;
