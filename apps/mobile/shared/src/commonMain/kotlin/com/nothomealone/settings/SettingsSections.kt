package com.nothomealone.settings

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.admin.FamilyRow
import com.nothomealone.location.phone.joinNames
import com.nothomealone.profile.ProfilePanel
import com.nothomealone.profile.languageName
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.accounts_profile_language_label
import com.nothomealone.resources.accounts_settings_mobile_about
import com.nothomealone.resources.accounts_settings_mobile_about_app
import com.nothomealone.resources.accounts_settings_mobile_builds_apk
import com.nothomealone.resources.accounts_settings_mobile_family_supporting
import com.nothomealone.resources.accounts_settings_mobile_follow_profile
import com.nothomealone.resources.accounts_settings_mobile_last_backup
import com.nothomealone.resources.accounts_settings_mobile_last_backup_failed
import com.nothomealone.resources.accounts_settings_mobile_more_on_web
import com.nothomealone.resources.accounts_settings_mobile_more_on_web_supporting
import com.nothomealone.resources.accounts_settings_mobile_no_backup_yet
import com.nothomealone.resources.accounts_settings_mobile_profile_supporting
import com.nothomealone.resources.accounts_settings_mobile_push_notifications
import com.nothomealone.resources.accounts_settings_mobile_server_updates
import com.nothomealone.resources.accounts_settings_mobile_sign_in_with_and
import com.nothomealone.resources.accounts_settings_mobile_sign_in_with_passkeys
import com.nothomealone.resources.accounts_settings_mobile_sign_in_with_password
import com.nothomealone.resources.accounts_settings_mobile_signed_in_devices
import com.nothomealone.resources.accounts_settings_mobile_this_device
import com.nothomealone.resources.accounts_settings_mobile_version_now
import com.nothomealone.resources.accounts_settings_mobile_version_out
import com.nothomealone.resources.accounts_settings_mobile_your_account
import com.nothomealone.resources.common_account_menu_notifications
import com.nothomealone.resources.common_account_menu_profile
import com.nothomealone.resources.common_account_menu_sign_in_methods
import com.nothomealone.resources.common_settings_backups_mobile_last_copy_failed
import com.nothomealone.resources.common_settings_family_name_label
import com.nothomealone.resources.common_settings_family_time_zone_label
import com.nothomealone.resources.common_settings_sections_backups
import com.nothomealone.resources.common_settings_sections_family
import com.nothomealone.resources.common_settings_sections_modules
import com.nothomealone.resources.common_sign_out
import com.nothomealone.resources.common_theme_label
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_bell_ring
import com.nothomealone.resources.ic_blocks
import com.nothomealone.resources.ic_database_backup
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_key_round
import com.nothomealone.resources.ic_languages
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_log_out
import com.nothomealone.resources.ic_moon
import com.nothomealone.resources.ic_server
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_sun_moon
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.mobile_app_lock_title
import com.nothomealone.resources.mobile_app_updates_title
import com.nothomealone.resources.notifications_settings_quiet_hours_title
import com.nothomealone.settings.backups.BackupOutcome
import com.nothomealone.settings.backups.BackupStatus
import com.nothomealone.settings.notifications.NotificationSettings
import com.nothomealone.settings.notifications.groupNotificationTypes
import com.nothomealone.settings.notifications.namedType
import com.nothomealone.settings.notifications.quietHoursText
import com.nothomealone.settings.notifications.title
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.updates.UpdatesOverview
import com.nothomealone.text.shortMomentText
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.FoundSetting
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.todayIn
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock

/** Today on this phone, in its time zone, which says when something last happened. */
internal class PhoneClock(
    val zone: TimeZone = TimeZone.currentSystemDefault(),
    val today: LocalDate = Clock.System.todayIn(zone),
)

/** One of Settings' rows, and what finding a setting finds of it. */
internal class Setting(
    val text: String,
    val icon: DrawableResource,
    /** Null for a row that only says something. */
    val onOpen: (() -> Unit)? = null,
    val supporting: String? = null,
    val value: String? = null,
    val opensWeb: Boolean = false,
    /** False for a row that acts where it is, so it has no arrow to another screen. */
    val pushes: Boolean = true,
    /** Drawn in place of the [icon], such as the member's avatar. */
    val lead: (@Composable () -> Unit)? = null,
    /** What it is found by, where the row's own [text] doesn't name the setting. */
    val foundAs: String = text,
    /** The settings inside its screen. */
    val inside: List<FoundSetting> = emptyList(),
)

internal class SettingsSection(
    /** Null for what comes before the first section. */
    val title: String?,
    val settings: List<Setting>,
) {
    fun found(): List<FoundSetting> =
        settings.flatMap { setting ->
            val own =
                setting.onOpen?.let {
                    FoundSetting(setting.foundAs, setting.icon, value = setting.value, where = title, onOpen = it)
                }
            listOfNotNull(own) + setting.inside
        }
}

/** Settings' rows by section, only those the member may see. */
@Composable
internal fun settingsSections(
    uiState: SettingsUiState,
    actions: SettingsActions,
    clock: PhoneClock,
    appLock: AppLockSetting?,
    onOpenPanel: (SettingsPanel) -> Unit,
): List<SettingsSection> =
    listOf(
        SettingsSection(
            stringResource(Res.string.accounts_settings_mobile_your_account),
            listOfNotNull(
                profileSetting(uiState, actions),
                notificationsSetting(uiState.glance.notifications, actions),
                signInMethodsSetting(uiState.glance.signInMethods, actions),
                Setting(
                    text = stringResource(Res.string.accounts_settings_mobile_signed_in_devices),
                    icon = Res.drawable.ic_smartphone,
                    value = uiState.glance.devices?.toString(),
                    onOpen = actions.onOpenSessions,
                ),
            ),
        ),
        SettingsSection(stringResource(Res.string.accounts_settings_mobile_this_device), phoneSettings(uiState, appLock, onOpenPanel)),
        SettingsSection(
            stringResource(Res.string.common_settings_sections_family),
            uiState.familyRows.map { familySetting(it, uiState.glance, actions, clock) },
        ),
        SettingsSection(
            stringResource(Res.string.accounts_settings_mobile_about),
            listOfNotNull(
                appUpdatesSetting(actions).takeIf { uiState.updatesInApp },
                Setting(
                    text = stringResource(Res.string.accounts_settings_mobile_about_app),
                    icon = Res.drawable.ic_info,
                    value = uiState.appVersion,
                    onOpen = actions.onOpenAbout,
                ),
            ),
        ),
    ).filter { it.settings.isNotEmpty() }

/** App updates, where a version is picked and installed; only the direct APK has it. */
@Composable
private fun appUpdatesSetting(actions: SettingsActions): Setting =
    Setting(
        text = stringResource(Res.string.mobile_app_updates_title),
        icon = Res.drawable.ic_smartphone,
        supporting = stringResource(Res.string.accounts_settings_mobile_builds_apk),
        onOpen = actions.onOpenAppUpdates,
    )

@Composable
internal fun SettingsSectionRows(section: SettingsSection) {
    section.title?.let { SectionTitle(it) }
    section.settings.forEach { setting ->
        val lead = setting.lead ?: { LeadTile(setting.icon) }
        if (setting.pushes) {
            SettingRow(
                text = setting.text,
                lead = lead,
                supporting = setting.supporting,
                value = setting.value,
                opensWeb = setting.opensWeb,
                onClick = setting.onOpen,
            )
        } else {
            ScreenRow(
                title = setting.text,
                supporting = setting.supporting,
                value = setting.value,
                wrap = largeText,
                lead = lead,
                onClick = setting.onOpen,
            )
        }
    }
}

@Composable
private fun profileSetting(
    uiState: SettingsUiState,
    actions: SettingsActions,
): Setting? {
    val member = uiState.member ?: return null
    val onOpen = actions.onOpenProfile ?: return null
    val profile = stringResource(Res.string.common_account_menu_profile)
    return Setting(
        text = member.displayName,
        icon = Res.drawable.ic_user,
        supporting = stringResource(Res.string.accounts_settings_mobile_profile_supporting),
        foundAs = profile,
        inside =
            ProfilePanel.findable.map { panel ->
                FoundSetting(stringResource(panel.title), panel.icon, where = profile, onOpen = { onOpen(panel) })
            } +
                FoundSetting(
                    text = stringResource(Res.string.common_sign_out),
                    icon = Res.drawable.ic_log_out,
                    where = profile,
                    onOpen = { onOpen(null) },
                ),
        lead = {
            Avatar(
                name = member.displayName,
                color = memberColor(member.colour),
                photoUrl = uiState.photoUrl,
                // The row says the name already.
                modifier = Modifier.clearAndSetSemantics {},
            )
        },
        onOpen = { onOpen(null) },
    )
}

@Composable
private fun notificationsSetting(
    settings: NotificationSettings?,
    actions: SettingsActions,
): Setting {
    val title = stringResource(Res.string.common_account_menu_notifications)
    return Setting(
        text = title,
        icon = Res.drawable.ic_bell,
        supporting = settings?.let { quietHoursText(it.quietHours) },
        inside =
            listOf(
                FoundSetting(
                    text = stringResource(Res.string.accounts_settings_mobile_push_notifications),
                    icon = Res.drawable.ic_bell_ring,
                    where = title,
                    onOpen = actions.onOpenNotifications,
                ),
                FoundSetting(
                    text = stringResource(Res.string.notifications_settings_quiet_hours_title),
                    icon = Res.drawable.ic_moon,
                    where = title,
                    onOpen = actions.onOpenQuietHours,
                ),
            ) + settings?.let { foundTypes(it, where = title, onOpen = actions.onOpenNotificationType) }.orEmpty(),
        onOpen = actions.onOpenNotifications,
    )
}

/** Each notification type, which says its module too, as two modules name one the same. */
@Composable
private fun foundTypes(
    settings: NotificationSettings,
    where: String,
    onOpen: (type: String) -> Unit,
): List<FoundSetting> =
    groupNotificationTypes(settings.types).flatMap { group ->
        val module = group.title()
        group.types.map { type ->
            val named = namedType(type)
            FoundSetting(named.name, named.icon, where = "$where · $module", onOpen = { onOpen(type.type) })
        }
    }

@Composable
private fun signInMethodsSetting(
    methods: SignInMethods?,
    actions: SettingsActions,
): Setting =
    Setting(
        text = stringResource(Res.string.common_account_menu_sign_in_methods),
        icon = Res.drawable.ic_key_round,
        supporting = methods?.let { signInMethodsText(it) },
        onOpen = actions.onOpenSignInMethods,
    )

/** How the member signs in: "Passkeys, password and Google"; null for one who can't yet. */
@Composable
private fun signInMethodsText(methods: SignInMethods): String? {
    val names =
        listOfNotNull(
            stringResource(Res.string.accounts_settings_mobile_sign_in_with_passkeys).takeIf { methods.passkeys.isNotEmpty() },
            stringResource(Res.string.accounts_settings_mobile_sign_in_with_password).takeIf { methods.hasPassword },
        ) + methods.linkedSignIns.filter { it.providerEnabled }.map { it.providerName }
    return joinNames(names) { rest, last -> stringResource(Res.string.accounts_settings_mobile_sign_in_with_and, rest, last) }
        .replaceFirstChar { it.uppercase() }
        .ifEmpty { null }
}

@Composable
private fun phoneSettings(
    uiState: SettingsUiState,
    appLock: AppLockSetting?,
    onOpenPanel: (SettingsPanel) -> Unit,
): List<Setting> {
    val language = uiState.phoneLanguage ?: uiState.profileLanguage
    return listOfNotNull(
        Setting(
            text = stringResource(Res.string.common_theme_label),
            icon = Res.drawable.ic_sun_moon,
            value = stringResource(themeName(uiState.themeMode)),
            onOpen = { onOpenPanel(SettingsPanel.Theme) },
        ),
        Setting(
            text = stringResource(Res.string.accounts_profile_language_label),
            icon = Res.drawable.ic_languages,
            value = language?.let { languageName(it) } ?: stringResource(Res.string.accounts_settings_mobile_follow_profile),
            onOpen = { onOpenPanel(SettingsPanel.Language) },
        ),
        appLock?.let {
            Setting(
                text = stringResource(Res.string.mobile_app_lock_title),
                icon = Res.drawable.ic_lock,
                value = stringResource(appLockValue(it.lockAgain)),
                onOpen = { onOpenPanel(SettingsPanel.AppLock) },
            )
        },
    )
}

@Composable
private fun familySetting(
    row: FamilyRow,
    glance: SettingsGlance,
    actions: SettingsActions,
    clock: PhoneClock,
): Setting =
    when (row) {
        FamilyRow.Members -> {
            Setting(
                text = stringResource(Res.string.accounts_members_title),
                icon = Res.drawable.ic_users,
                value = glance.members?.toString(),
                onOpen = actions.onOpenMembers,
            )
        }

        FamilyRow.Family -> {
            familySettingsSetting(actions)
        }

        FamilyRow.Backups -> {
            Setting(
                text = stringResource(Res.string.common_settings_sections_backups),
                icon = Res.drawable.ic_database_backup,
                supporting = glance.backups?.let { backupsText(it, clock) },
                onOpen = actions.onOpenBackups,
            )
        }

        FamilyRow.Updates -> {
            Setting(
                text = stringResource(Res.string.accounts_settings_mobile_server_updates),
                icon = Res.drawable.ic_server,
                supporting = glance.updates?.let { updatesText(it) },
                onOpen = actions.onOpenUpdates,
            )
        }

        FamilyRow.MoreOnWeb -> {
            Setting(
                text = stringResource(Res.string.accounts_settings_mobile_more_on_web),
                icon = Res.drawable.ic_globe,
                supporting = stringResource(Res.string.accounts_settings_mobile_more_on_web_supporting),
                opensWeb = true,
                onOpen = { actions.onOpenOnWeb(AdminWebPaths.SETTINGS) },
            )
        }
    }

@Composable
private fun familySettingsSetting(actions: SettingsActions): Setting {
    val title = stringResource(Res.string.common_settings_sections_family)
    return Setting(
        text = title,
        icon = Res.drawable.ic_house,
        supporting = stringResource(Res.string.accounts_settings_mobile_family_supporting),
        inside =
            listOf(
                Res.string.common_settings_family_name_label to Res.drawable.ic_house,
                Res.string.common_settings_family_time_zone_label to Res.drawable.ic_globe,
                Res.string.common_settings_sections_modules to Res.drawable.ic_blocks,
            ).map { (name, icon) -> FoundSetting(stringResource(name), icon, where = title, onOpen = actions.onOpenFamily) },
        onOpen = actions.onOpenFamily,
    )
}

@Composable
private fun backupsText(
    status: BackupStatus,
    clock: PhoneClock,
): String {
    val last = status.lastSnapshot
    return when {
        status.failing?.onlyCopy == true -> {
            stringResource(Res.string.common_settings_backups_mobile_last_copy_failed)
        }

        status.failing != null || last?.outcome == BackupOutcome.Failed -> {
            stringResource(Res.string.accounts_settings_mobile_last_backup_failed)
        }

        last == null -> {
            stringResource(Res.string.accounts_settings_mobile_no_backup_yet)
        }

        else -> {
            val moment = shortMomentText(last.at, clock.zone, clock.today)
            stringResource(Res.string.accounts_settings_mobile_last_backup, moment)
        }
    }
}

@Composable
private fun updatesText(overview: UpdatesOverview): String {
    val newer = (overview.git?.latestVersion ?: overview.latest?.version).takeIf { overview.newer }
    return if (newer != null) {
        stringResource(Res.string.accounts_settings_mobile_version_out, newer)
    } else {
        stringResource(Res.string.accounts_settings_mobile_version_now, overview.running.version)
    }
}
