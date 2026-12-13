ALTER TABLE `security_settings` ADD `own_idle_minutes` integer DEFAULT 43200 NOT NULL;--> statement-breakpoint
ALTER TABLE `security_settings` ADD `own_max_minutes` integer DEFAULT 259200 NOT NULL;--> statement-breakpoint
ALTER TABLE `security_settings` ADD `shared_idle_minutes` integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE `security_settings` ADD `shared_max_minutes` integer DEFAULT 720 NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `shared_device` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `user_agent` text;--> statement-breakpoint
ALTER TABLE `sessions` ADD `ip` text;