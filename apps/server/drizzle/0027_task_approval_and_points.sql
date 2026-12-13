CREATE TABLE `task_points_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer NOT NULL,
	`reason` text,
	`task_id` text,
	`task_title` text,
	`by_member_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`by_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "task_points_entries_amount_check" CHECK("task_points_entries"."amount" <> 0),
	CONSTRAINT "task_points_entries_kind_check" CHECK("task_points_entries"."kind" IN ('task-approved', 'approval-undone', 'by-hand')),
	CONSTRAINT "task_points_entries_by_hand_check" CHECK(("task_points_entries"."kind" = 'by-hand') = ("task_points_entries"."reason" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX `task_points_entries_family_member_idx` ON `task_points_entries` (`family_id`,`member_id`,`created_at`,`id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`owner_id` text NOT NULL,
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
	FOREIGN KEY (`assignee_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`done_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`points_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approved_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sent_back_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`series_id`) REFERENCES `task_series`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`next_copy_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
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
INSERT INTO `__new_tasks`("id", "family_id", "owner_id", "title", "description", "category", "priority", "assignee_id", "private", "due_date", "due_time", "points", "status", "done_by", "done_at", "points_member_id", "approved_by", "approved_at", "sent_back_by", "sent_back_at", "sent_back_reason", "created_at", "updated_at", "series_id", "next_copy_id") SELECT "id", "family_id", "owner_id", "title", "description", "category", "priority", "assignee_id", "private", "due_date", "due_time", "points", "status", "done_by", "done_at", NULL, NULL, NULL, NULL, NULL, NULL, "created_at", "updated_at", "series_id", "next_copy_id" FROM `tasks`;--> statement-breakpoint
DROP TABLE `tasks`;--> statement-breakpoint
ALTER TABLE `__new_tasks` RENAME TO `tasks`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `tasks_family_series_idx` ON `tasks` (`family_id`,`series_id`);--> statement-breakpoint
CREATE INDEX `tasks_family_status_idx` ON `tasks` (`family_id`,`status`,`due_date`);--> statement-breakpoint
CREATE INDEX `tasks_family_done_idx` ON `tasks` (`family_id`,`done_at`);--> statement-breakpoint
CREATE INDEX `tasks_family_owner_idx` ON `tasks` (`family_id`,`owner_id`);