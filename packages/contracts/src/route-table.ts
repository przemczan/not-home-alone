import { accountsRoutes } from "./accounts.ts";
import { aiProviderRoutes } from "./ai-provider.ts";
import { appSignInRoutes } from "./app-sign-in.ts";
import {
  assistantSettingsRoutes,
  assistantSignInRoutes,
  ownAssistantsRoutes,
} from "./assistants.ts";
import { auditLogRoutes } from "./audit-log.ts";
import { backupsRoutes } from "./backups.ts";
import { barRoutes } from "./bar.ts";
import { securitySettingsRoutes, sessionLifetimesRoutes } from "./security-settings.ts";
import { sessionsRoutes } from "./sessions.ts";
import { signInMethodsRoutes } from "./sign-in-methods.ts";
import { ssoRoutes } from "./sso.ts";
import { calendarFeedRoutes } from "./calendar/feed.ts";
import { outsideCalendarRoutes } from "./calendar/outside-calendars.ts";
import { calendarRoutes } from "./calendar/routes.ts";
import { chatRoutes } from "./chat/routes.ts";
import { documentsRoutes } from "./documents/routes.ts";
import { emailSettingsRoutes } from "./email-settings.ts";
import { familySettingsRoutes } from "./family-settings.ts";
import { fileSettingsRoutes } from "./file-settings.ts";
import { filesFolderRoutes } from "./files-folder.ts";
import { filesRoutes } from "./files.ts";
import {
  connectionsRoutes,
  integrationSessionActionRoutes,
  integrationSessionRoutes,
} from "./integrations.ts";
import { invitationsRoutes } from "./invitations.ts";
import { justSayItRoutes } from "./just-say-it.ts";
import { memberManagementRoutes } from "./member-management.ts";
import { memberPermissionsRoutes } from "./member-permissions.ts";
import { modulesRoutes } from "./modules.ts";
import { notesRoutes } from "./notes/routes.ts";
import { locationCheckInRoutes } from "./location/check-ins.ts";
import {
  locationConnectionRoutes,
  placesForConnectionsRoutes,
} from "./location/connection-places.ts";
import { whoIsHomeRoutes } from "./location/home-or-away.ts";
import { locationMapRoutes, locationSettingsRoutes } from "./location/maps.ts";
import { locationPlaceRoutes } from "./location/places.ts";
import { locationReminderRoutes } from "./location/reminders.ts";
import { locationSearchRoutes } from "./location/search.ts";
import { locationRoutes } from "./location/routes.ts";
import { notificationSettingsRoutes } from "./notification-settings.ts";
import { notificationsRoutes } from "./notifications.ts";
import { passkeysRoutes } from "./passkeys.ts";
import { platformRoutes } from "./platform.ts";
import { emailConfirmationRoutes, profileRoutes } from "./profile.ts";
import type { RouteDefinition } from "./route.ts";
import { rewardsRoutes } from "./rewards/routes.ts";
import { shoppingListRoutes } from "./shopping-list/routes.ts";
import { tasksRoutes } from "./tasks/routes.ts";
import { updatesRoutes } from "./updates.ts";
import { uploadsRoutes } from "./uploads.ts";
import { webPushRoutes } from "./web-push.ts";
import { webhooksRoutes } from "./webhooks.ts";

/** Every route of the API, which the server registers and the OpenAPI file is generated from. */
export const routeTable: readonly RouteDefinition[] = [
  ...Object.values(platformRoutes),
  ...Object.values(accountsRoutes),
  ...Object.values(sessionsRoutes),
  ...Object.values(appSignInRoutes),
  ...Object.values(signInMethodsRoutes),
  ...Object.values(passkeysRoutes),
  ...Object.values(ssoRoutes),
  ...Object.values(invitationsRoutes),
  ...Object.values(memberManagementRoutes),
  ...Object.values(memberPermissionsRoutes),
  ...Object.values(profileRoutes),
  ...Object.values(emailConfirmationRoutes),
  ...Object.values(modulesRoutes),
  ...Object.values(barRoutes),
  ...Object.values(fileSettingsRoutes),
  ...Object.values(filesFolderRoutes),
  ...Object.values(emailSettingsRoutes),
  ...Object.values(backupsRoutes),
  ...Object.values(updatesRoutes),
  ...Object.values(familySettingsRoutes),
  ...Object.values(securitySettingsRoutes),
  ...Object.values(sessionLifetimesRoutes),
  ...Object.values(auditLogRoutes),
  ...Object.values(connectionsRoutes),
  ...Object.values(integrationSessionRoutes),
  ...Object.values(integrationSessionActionRoutes),
  ...Object.values(placesForConnectionsRoutes),
  ...Object.values(whoIsHomeRoutes),
  ...Object.values(aiProviderRoutes),
  ...Object.values(justSayItRoutes),
  ...Object.values(assistantSettingsRoutes),
  ...Object.values(ownAssistantsRoutes),
  ...Object.values(assistantSignInRoutes),
  ...Object.values(notificationsRoutes),
  ...Object.values(notificationSettingsRoutes),
  ...Object.values(webPushRoutes),
  ...Object.values(uploadsRoutes),
  ...Object.values(filesRoutes),
  ...Object.values(shoppingListRoutes),
  ...Object.values(calendarRoutes),
  ...Object.values(calendarFeedRoutes),
  ...Object.values(outsideCalendarRoutes),
  ...Object.values(tasksRoutes),
  ...Object.values(rewardsRoutes),
  ...Object.values(notesRoutes),
  ...Object.values(chatRoutes),
  ...Object.values(locationRoutes),
  ...Object.values(locationMapRoutes),
  ...Object.values(locationSettingsRoutes),
  ...Object.values(locationPlaceRoutes),
  ...Object.values(locationReminderRoutes),
  ...Object.values(locationSearchRoutes),
  ...Object.values(locationCheckInRoutes),
  ...Object.values(locationConnectionRoutes),
  ...Object.values(documentsRoutes),
  ...Object.values(webhooksRoutes),
];
