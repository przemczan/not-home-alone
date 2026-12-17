CREATE TABLE `email_settings` (
	`family_id` text PRIMARY KEY NOT NULL,
	`host` text NOT NULL,
	`port` integer NOT NULL,
	`security` text NOT NULL,
	`username` text,
	`sealed_password` blob,
	`sender_address` text NOT NULL,
	`sender_name` text,
	`changed_at` integer NOT NULL,
	`changed_by_member_id` text NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "email_settings_security_check" CHECK("email_settings"."security" IN ('tls', 'starttls', 'none'))
);
