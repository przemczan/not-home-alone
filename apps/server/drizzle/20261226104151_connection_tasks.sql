CREATE TABLE `handled_requests` (
	`family_id` text NOT NULL,
	`connection_id` text NOT NULL,
	`operation_id` text NOT NULL,
	`key` text NOT NULL,
	`result` text,
	`handled_at` integer NOT NULL,
	PRIMARY KEY(`family_id`, `connection_id`, `operation_id`, `key`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `handled_requests_family_handled_idx` ON `handled_requests` (`family_id`,`handled_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`owner_id` text,
	`owner_connection_id` text,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`category` text NOT NULL,
	`priority` text NOT NULL,
	`assignee_id` text,
	`private` integer NOT NULL,
	`due_date` text,
	`due_time` text,
	`points` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`done_by` text,
	`done_at` integer,
	`points_member_id` text,
	`approved_by` text,
	`approved_at` integer,
	`sent_back_by` text,
	`sent_back_at` integer,
	`sent_back_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`series_id` text,
	`next_copy_id` text,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assignee_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`done_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`points_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approved_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sent_back_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`series_id`) REFERENCES `task_series`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`next_copy_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "tasks_owner_check" CHECK(("__new_tasks"."owner_id" IS NULL) <> ("__new_tasks"."owner_connection_id" IS NULL) AND ("__new_tasks"."private" = 0 OR "__new_tasks"."owner_id" IS NOT NULL)),
	CONSTRAINT "tasks_done_check" CHECK(("__new_tasks"."done_by" IS NULL) = ("__new_tasks"."done_at" IS NULL)),
	CONSTRAINT "tasks_due_time_check" CHECK("__new_tasks"."due_time" IS NULL OR "__new_tasks"."due_date" IS NOT NULL),
	CONSTRAINT "tasks_points_check" CHECK("__new_tasks"."points" BETWEEN 0 AND 100),
	CONSTRAINT "tasks_status_check" CHECK("__new_tasks"."status" IN ('open', 'waiting-for-approval', 'done')),
	CONSTRAINT "tasks_status_done_check" CHECK(("__new_tasks"."status" = 'open') = ("__new_tasks"."done_by" IS NULL) AND ("__new_tasks"."status" <> 'waiting-for-approval' OR "__new_tasks"."points_member_id" IS NOT NULL) AND ("__new_tasks"."status" <> 'open' OR "__new_tasks"."points_member_id" IS NULL)),
	CONSTRAINT "tasks_approved_check" CHECK(("__new_tasks"."approved_by" IS NULL) = ("__new_tasks"."approved_at" IS NULL) AND ("__new_tasks"."approved_by" IS NULL OR "__new_tasks"."status" = 'done')),
	CONSTRAINT "tasks_sent_back_check" CHECK(("__new_tasks"."sent_back_by" IS NULL) = ("__new_tasks"."sent_back_at" IS NULL) AND ("__new_tasks"."sent_back_by" IS NULL) = ("__new_tasks"."sent_back_reason" IS NULL)),
	CONSTRAINT "tasks_private_points_check" CHECK("__new_tasks"."private" = 0 OR "__new_tasks"."points" = 0)
);
--> statement-breakpoint
INSERT INTO `__new_tasks`("id", "family_id", "owner_id", "owner_connection_id", "title", "description", "category", "priority", "assignee_id", "private", "due_date", "due_time", "points", "status", "done_by", "done_at", "points_member_id", "approved_by", "approved_at", "sent_back_by", "sent_back_at", "sent_back_reason", "created_at", "updated_at", "series_id", "next_copy_id") SELECT "id", "family_id", "owner_id", NULL, "title", "description", "category", "priority", "assignee_id", "private", "due_date", "due_time", "points", "status", "done_by", "done_at", "points_member_id", "approved_by", "approved_at", "sent_back_by", "sent_back_at", "sent_back_reason", "created_at", "updated_at", "series_id", "next_copy_id" FROM `tasks`;--> statement-breakpoint
DROP TABLE `tasks`;--> statement-breakpoint
ALTER TABLE `__new_tasks` RENAME TO `tasks`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `tasks_family_series_idx` ON `tasks` (`family_id`,`series_id`);--> statement-breakpoint
CREATE INDEX `tasks_family_status_idx` ON `tasks` (`family_id`,`status`,`due_date`);--> statement-breakpoint
CREATE INDEX `tasks_family_done_idx` ON `tasks` (`family_id`,`done_at`);--> statement-breakpoint
CREATE INDEX `tasks_family_owner_idx` ON `tasks` (`family_id`,`owner_id`);