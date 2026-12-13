ALTER TABLE `backup_status` ADD `daily_failure` text;--> statement-breakpoint
ALTER TABLE `backup_status` DROP COLUMN `daily_failing`;