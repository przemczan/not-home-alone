CREATE TABLE `location_connection_latest` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`recorded_at` integer NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`accuracy_m` real NOT NULL,
	`silent_at_rest` integer,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_connection_place_presence` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`place_id` text NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`, `place_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`place_id`) REFERENCES `location_places`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_home_or_away_endings` (
	`family_id` text PRIMARY KEY NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `location_places` ADD `connections_may_know` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `location_reminder_phones` ADD `can_send_for_connections` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `location_reminder_phones` ADD `told_to_send_for_connections` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `location_sharing` ADD `connections_without_sharing_since` integer;--> statement-breakpoint
ALTER TABLE `location_sharing` ADD `connections_without_sharing_to_ask` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `webhook_outbox` ADD `about_place_id` text;--> statement-breakpoint
ALTER TABLE `webhooks` ADD `set_up_again` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `location_places` SET `connections_may_know` = `is_home`;--> statement-breakpoint
UPDATE `location_sharing` SET `connections_without_sharing_to_ask` = `connections_may_know_when_home`;--> statement-breakpoint
INSERT INTO `location_connection_latest` (`family_id`, `member_id`, `recorded_at`, `latitude`, `longitude`, `accuracy_m`, `silent_at_rest`)
SELECT latest.`family_id`, latest.`member_id`, latest.`recorded_at`, latest.`latitude`, latest.`longitude`, latest.`accuracy_m`, latest.`silent_at_rest`
FROM `location_latest` latest
JOIN `location_sharing` sharing ON sharing.`family_id` = latest.`family_id` AND sharing.`member_id` = latest.`member_id`
WHERE sharing.`connections_may_know_when_home` = 1;--> statement-breakpoint
INSERT INTO `location_connection_place_presence` (`family_id`, `member_id`, `place_id`)
SELECT presence.`family_id`, presence.`member_id`, presence.`place_id`
FROM `location_place_presence` presence
JOIN `location_sharing` sharing ON sharing.`family_id` = presence.`family_id` AND sharing.`member_id` = presence.`member_id`
WHERE sharing.`connections_may_know_when_home` = 1;--> statement-breakpoint
INSERT INTO `location_home_or_away_endings` (`family_id`) SELECT `id` FROM `families`;--> statement-breakpoint
UPDATE `webhooks` SET
  `set_up_again` = 1,
  `events` = (
    SELECT json_group_array(choice.value) FROM json_each(`webhooks`.`events`) choice
    WHERE choice.value NOT IN ('someone-gets-home-or-leaves', 'everyone-is-out', 'first-one-is-back')
  )
WHERE EXISTS (
  SELECT 1 FROM json_each(`webhooks`.`events`) choice
  WHERE choice.value IN ('someone-gets-home-or-leaves', 'everyone-is-out', 'first-one-is-back')
);--> statement-breakpoint
UPDATE `webhook_deliveries` SET `state` = 'given-up', `next_try_at` = NULL, `finished_at` = CAST(unixepoch('subsec') * 1000 AS INTEGER)
WHERE `state` = 'waiting' AND `outbox_id` IN (
  SELECT `id` FROM `webhook_outbox`
  WHERE `event_type` IN ('location.member-got-home', 'location.member-left-home', 'location.everyone-out', 'location.someone-home')
);
