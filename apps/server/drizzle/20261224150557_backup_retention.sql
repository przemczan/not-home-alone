CREATE TABLE `backup_retention` (
	`id` integer PRIMARY KEY NOT NULL,
	`daily_and_manual` integer NOT NULL,
	`pre_update` integer NOT NULL,
	`pre_restore` integer NOT NULL,
	`archives` integer NOT NULL,
	`changed_at` integer NOT NULL,
	`changed_by_member_id` text NOT NULL,
	CONSTRAINT "backup_retention_single_row_check" CHECK("backup_retention"."id" = 1),
	CONSTRAINT "backup_retention_counts_check" CHECK("backup_retention"."daily_and_manual" >= 1 AND "backup_retention"."pre_update" >= 1 AND "backup_retention"."pre_restore" >= 1 AND "backup_retention"."archives" >= 1)
);
