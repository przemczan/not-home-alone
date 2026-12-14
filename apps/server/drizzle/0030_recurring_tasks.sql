CREATE TABLE `task_series` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`unit` text NOT NULL,
	`interval` integer NOT NULL,
	`weekdays` integer,
	`day_of_month` integer,
	`anchor_date` text NOT NULL,
	`end_kind` text NOT NULL,
	`end_date` text,
	`end_count` integer,
	`copies_made` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "task_series_unit_check" CHECK("task_series"."unit" IN ('day', 'week', 'month', 'year')),
	CONSTRAINT "task_series_interval_check" CHECK("task_series"."interval" BETWEEN 1 AND 99),
	CONSTRAINT "task_series_weekdays_check" CHECK(("task_series"."unit" = 'week') = ("task_series"."weekdays" IS NOT NULL) AND ("task_series"."weekdays" IS NULL OR "task_series"."weekdays" BETWEEN 1 AND 127)),
	CONSTRAINT "task_series_day_of_month_check" CHECK(("task_series"."unit" = 'month') = ("task_series"."day_of_month" IS NOT NULL) AND ("task_series"."day_of_month" IS NULL OR "task_series"."day_of_month" BETWEEN 1 AND 31)),
	CONSTRAINT "task_series_end_kind_check" CHECK("task_series"."end_kind" IN ('never', 'on', 'after')),
	CONSTRAINT "task_series_end_date_check" CHECK(("task_series"."end_kind" = 'on') = ("task_series"."end_date" IS NOT NULL)),
	CONSTRAINT "task_series_end_count_check" CHECK(("task_series"."end_kind" = 'after') = ("task_series"."end_count" IS NOT NULL) AND ("task_series"."end_count" IS NULL OR "task_series"."end_count" BETWEEN 1 AND 999)),
	CONSTRAINT "task_series_copies_made_check" CHECK("task_series"."copies_made" >= 1)
);
--> statement-breakpoint
CREATE INDEX `task_series_family_owner_idx` ON `task_series` (`family_id`,`owner_id`);--> statement-breakpoint
ALTER TABLE `tasks` ADD `series_id` text REFERENCES task_series(id);--> statement-breakpoint
ALTER TABLE `tasks` ADD `next_copy_id` text REFERENCES tasks(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `tasks_family_series_idx` ON `tasks` (`family_id`,`series_id`);