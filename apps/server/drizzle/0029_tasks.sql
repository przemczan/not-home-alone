CREATE TABLE `task_checklist_steps` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`task_id` text NOT NULL,
	`position` integer NOT NULL,
	`text` text NOT NULL,
	`ticked` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `task_checklist_steps_family_task_idx` ON `task_checklist_steps` (`family_id`,`task_id`,`position`);--> statement-breakpoint
CREATE TABLE `tasks` (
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
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assignee_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`done_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "tasks_done_check" CHECK(("tasks"."done_by" IS NULL) = ("tasks"."done_at" IS NULL)),
	CONSTRAINT "tasks_due_time_check" CHECK("tasks"."due_time" IS NULL OR "tasks"."due_date" IS NOT NULL),
	CONSTRAINT "tasks_points_check" CHECK("tasks"."points" BETWEEN 0 AND 100),
	CONSTRAINT "tasks_status_check" CHECK("tasks"."status" IN ('open', 'done'))
);
--> statement-breakpoint
CREATE INDEX `tasks_family_status_idx` ON `tasks` (`family_id`,`status`,`due_date`);--> statement-breakpoint
CREATE INDEX `tasks_family_done_idx` ON `tasks` (`family_id`,`done_at`);--> statement-breakpoint
CREATE INDEX `tasks_family_owner_idx` ON `tasks` (`family_id`,`owner_id`);