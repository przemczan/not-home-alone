CREATE TABLE `document_reminded_members` (
	`family_id` text NOT NULL,
	`document_id` text NOT NULL,
	`member_id` text NOT NULL,
	PRIMARY KEY(`document_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `document_reminded_members_family_document_idx` ON `document_reminded_members` (`family_id`,`document_id`);--> statement-breakpoint
CREATE TABLE `document_reminders` (
	`family_id` text NOT NULL,
	`document_id` text NOT NULL,
	`choice` text NOT NULL,
	PRIMARY KEY(`document_id`, `choice`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `document_reminders_family_document_idx` ON `document_reminders` (`family_id`,`document_id`);