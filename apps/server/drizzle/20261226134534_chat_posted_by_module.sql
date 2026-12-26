ALTER TABLE `chat_messages` ADD `posted_by_module` text;--> statement-breakpoint
-- Location's check-ins posted so far, as far as they can be told: those at a family place, by their link.
UPDATE `chat_messages` SET `posted_by_module` = 'location'
  WHERE `link_module` = 'location'
    AND `conversation_id` IN (SELECT `id` FROM `chat_conversations` WHERE `kind` = 'general');
