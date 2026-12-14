ALTER TABLE `chat_message_files` ADD `thumbnail_file_id` text REFERENCES files(id);--> statement-breakpoint
ALTER TABLE `chat_message_files` ADD `display_file_id` text REFERENCES files(id);--> statement-breakpoint
ALTER TABLE `chat_message_files` ADD `width` integer;--> statement-breakpoint
ALTER TABLE `chat_message_files` ADD `height` integer;--> statement-breakpoint
CREATE INDEX `chat_message_files_family_thumbnail_idx` ON `chat_message_files` (`family_id`,`thumbnail_file_id`);--> statement-breakpoint
CREATE INDEX `chat_message_files_family_display_idx` ON `chat_message_files` (`family_id`,`display_file_id`);