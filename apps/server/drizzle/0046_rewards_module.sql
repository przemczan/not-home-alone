-- Rewards and points become their own module, `rewards` (docs/rewards/spec.md). Data only: the
-- `task_*` tables stay as they are. Each member keeps on Rewards the permission they had on Tasks.
INSERT INTO `member_module_permissions` (`family_id`, `member_id`, `module_key`, `permission`, `changed_at`, `changed_by_member_id`)
SELECT `family_id`, `member_id`, 'rewards', `permission`, `changed_at`, `changed_by_member_id`
FROM `member_module_permissions` AS `tasks`
WHERE `tasks`.`module_key` = 'tasks'
  AND NOT EXISTS (
    SELECT 1 FROM `member_module_permissions` AS `rewards`
    WHERE `rewards`.`family_id` = `tasks`.`family_id`
      AND `rewards`.`member_id` = `tasks`.`member_id`
      AND `rewards`.`module_key` = 'rewards'
  );--> statement-breakpoint
-- A member's settings for the three reward notification types follow them to the new type names.
UPDATE `notification_type_settings`
SET `type` = 'rewards.' || substr(`type`, length('tasks.') + 1)
WHERE `type` IN ('tasks.reward-purchase-waiting', 'tasks.purchase-given', 'tasks.purchase-turned-down')
  AND NOT EXISTS (
    SELECT 1 FROM `notification_type_settings` AS `renamed`
    WHERE `renamed`.`family_id` = `notification_type_settings`.`family_id`
      AND `renamed`.`member_id` = `notification_type_settings`.`member_id`
      AND `renamed`.`type` = 'rewards.' || substr(`notification_type_settings`.`type`, length('tasks.') + 1)
  );--> statement-breakpoint
-- Stored notifications of those types belong to Rewards: their keys move to its namespace, keeping
-- their names, and their links to its screens, keeping any rest of the path or query.
UPDATE `notifications`
SET `type` = 'rewards.' || substr(`type`, length('tasks.') + 1),
    `module_key` = 'rewards',
    `namespace` = 'rewards',
    `link` = CASE
      WHEN `link` = '/tasks/rewards' OR substr(`link`, 1, length('/tasks/rewards') + 1) IN ('/tasks/rewards/', '/tasks/rewards?', '/tasks/rewards#')
        THEN '/rewards' || substr(`link`, length('/tasks/rewards') + 1)
      WHEN `link` = '/tasks/points' OR substr(`link`, 1, length('/tasks/points') + 1) IN ('/tasks/points/', '/tasks/points?', '/tasks/points#')
        THEN '/rewards/points' || substr(`link`, length('/tasks/points') + 1)
      ELSE `link`
    END
WHERE `type` IN ('tasks.reward-purchase-waiting', 'tasks.purchase-given', 'tasks.purchase-turned-down');--> statement-breakpoint
-- Rewards requires Tasks: a family that switched Tasks off has Rewards off too.
INSERT INTO `module_switches` (`family_id`, `module_key`, `switched_on`, `changed_at`, `changed_by_member_id`)
SELECT `family_id`, 'rewards', 0, `changed_at`, `changed_by_member_id`
FROM `module_switches` AS `tasks`
WHERE `tasks`.`module_key` = 'tasks'
  AND `tasks`.`switched_on` = 0
  AND NOT EXISTS (
    SELECT 1 FROM `module_switches` AS `rewards`
    WHERE `rewards`.`family_id` = `tasks`.`family_id` AND `rewards`.`module_key` = 'rewards'
  );
