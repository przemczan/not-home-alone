CREATE TABLE `update_runs` (
	`request_id` text PRIMARY KEY NOT NULL,
	`requested_by_member_id` text NOT NULL,
	`from_version` text NOT NULL,
	`to_version` text NOT NULL,
	`state` text NOT NULL,
	`step` text NOT NULL,
	`reason` text,
	`started_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `update_runs_started_at_idx` ON `update_runs` (`started_at`);