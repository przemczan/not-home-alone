CREATE TABLE `chat_message_files` (
	`file_id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`message_id` text NOT NULL,
	`position` integer NOT NULL,
	`name` text NOT NULL,
	`media_type` text NOT NULL,
	`size` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`message_id`) REFERENCES `chat_messages`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "chat_message_files_position_check" CHECK("chat_message_files"."position" BETWEEN 0 AND 9)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_message_files_message_position_idx` ON `chat_message_files` (`message_id`,`position`);--> statement-breakpoint
CREATE INDEX `chat_message_files_family_message_idx` ON `chat_message_files` (`family_id`,`message_id`);