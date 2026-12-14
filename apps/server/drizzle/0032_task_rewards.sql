CREATE TABLE `task_reward_purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`reward_id` text,
	`reward_name` text NOT NULL,
	`points` integer NOT NULL,
	`member_id` text NOT NULL,
	`status` text NOT NULL,
	`bought_at` integer NOT NULL,
	`decided_by` text,
	`decided_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reward_id`) REFERENCES `task_rewards`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`decided_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "task_reward_purchases_points_check" CHECK("task_reward_purchases"."points" BETWEEN 1 AND 10000),
	CONSTRAINT "task_reward_purchases_status_check" CHECK("task_reward_purchases"."status" IN ('waiting', 'given', 'turned-down')),
	CONSTRAINT "task_reward_purchases_decided_check" CHECK(("task_reward_purchases"."decided_by" IS NULL) = ("task_reward_purchases"."decided_at" IS NULL) AND ("task_reward_purchases"."status" = 'waiting') = ("task_reward_purchases"."decided_by" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `task_reward_purchases_family_member_idx` ON `task_reward_purchases` (`family_id`,`member_id`,`bought_at`);--> statement-breakpoint
CREATE INDEX `task_reward_purchases_family_status_idx` ON `task_reward_purchases` (`family_id`,`status`,`bought_at`);--> statement-breakpoint
CREATE INDEX `task_reward_purchases_family_reward_idx` ON `task_reward_purchases` (`family_id`,`reward_id`);--> statement-breakpoint
CREATE TABLE `task_rewards` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`cost` integer NOT NULL,
	`active` integer NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "task_rewards_cost_check" CHECK("task_rewards"."cost" BETWEEN 1 AND 10000)
);
--> statement-breakpoint
CREATE INDEX `task_rewards_family_name_idx` ON `task_rewards` (`family_id`,`name`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_task_points_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer NOT NULL,
	`reason` text,
	`task_id` text,
	`task_title` text,
	`purchase_id` text,
	`by_member_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`purchase_id`) REFERENCES `task_reward_purchases`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`by_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "task_points_entries_amount_check" CHECK("__new_task_points_entries"."amount" <> 0),
	CONSTRAINT "task_points_entries_kind_check" CHECK("__new_task_points_entries"."kind" IN ('task-approved', 'approval-undone', 'by-hand', 'reward-bought', 'reward-refunded')),
	CONSTRAINT "task_points_entries_purchase_check" CHECK(("__new_task_points_entries"."kind" IN ('reward-bought', 'reward-refunded')) = ("__new_task_points_entries"."purchase_id" IS NOT NULL)),
	CONSTRAINT "task_points_entries_by_hand_check" CHECK(("__new_task_points_entries"."kind" = 'by-hand') = ("__new_task_points_entries"."reason" IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO `__new_task_points_entries`("id", "family_id", "member_id", "kind", "amount", "reason", "task_id", "task_title", "purchase_id", "by_member_id", "created_at") SELECT "id", "family_id", "member_id", "kind", "amount", "reason", "task_id", "task_title", NULL, "by_member_id", "created_at" FROM `task_points_entries`;--> statement-breakpoint
DROP TABLE `task_points_entries`;--> statement-breakpoint
ALTER TABLE `__new_task_points_entries` RENAME TO `task_points_entries`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `task_points_entries_family_member_idx` ON `task_points_entries` (`family_id`,`member_id`,`created_at`,`id`);