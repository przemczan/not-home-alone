CREATE TABLE `backup_lock` (
	`id` integer PRIMARY KEY NOT NULL,
	`holder` text NOT NULL,
	`phase` text NOT NULL,
	`held_until` integer NOT NULL,
	CONSTRAINT "backup_lock_single_row_check" CHECK("backup_lock"."id" = 1),
	CONSTRAINT "backup_lock_phase_check" CHECK("backup_lock"."phase" IN ('snapshot', 'copy'))
);
--> statement-breakpoint
CREATE TABLE `backup_status` (
	`id` integer PRIMARY KEY NOT NULL,
	`last_snapshot_at` integer,
	`last_snapshot_kind` text,
	`last_snapshot_outcome` text,
	`last_snapshot_reason` text,
	`last_snapshot_bytes` integer,
	`last_archive_at` integer,
	`last_archive_outcome` text,
	`last_archive_reason` text,
	`last_daily_day` text,
	`daily_failing` integer DEFAULT false NOT NULL,
	`alerted_day` text,
	CONSTRAINT "backup_status_single_row_check" CHECK("backup_status"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `backup_target` (
	`id` integer PRIMARY KEY NOT NULL,
	`folder` text NOT NULL,
	`device` integer NOT NULL,
	`changed_at` integer NOT NULL,
	CONSTRAINT "backup_target_single_row_check" CHECK("backup_target"."id" = 1)
);
