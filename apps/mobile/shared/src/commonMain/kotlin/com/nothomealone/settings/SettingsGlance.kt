package com.nothomealone.settings

import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.backups.BackupStatus
import com.nothomealone.settings.backups.BackupsRepository
import com.nothomealone.settings.notifications.NotificationSettings
import com.nothomealone.settings.notifications.NotificationSettingsRepository
import com.nothomealone.settings.sessions.SessionsRepository
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.SignInMethodsRepository
import com.nothomealone.settings.updates.UpdatesOverview
import com.nothomealone.settings.updates.UpdatesRepository
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** What the server says the settings are set to, for their rows; what hasn't loaded is null, and its row says nothing. */
data class SettingsGlance(
    val notifications: NotificationSettings? = null,
    val signInMethods: SignInMethods? = null,
    /** How many devices the member is signed in on. */
    val devices: Int? = null,
    val members: Int? = null,
    val backups: BackupStatus? = null,
    val updates: UpdatesOverview? = null,
)

/** Reads the [SettingsGlance] from the repositories of the screens Settings opens, asking only for what the member may see. */
class SettingsGlances(
    private val notifications: NotificationSettingsRepository,
    private val signInMethods: SignInMethodsRepository,
    private val sessions: SessionsRepository,
    private val admin: AdminRepository,
    private val backups: BackupsRepository,
    private val updates: UpdatesRepository,
) {
    /** The glance of a member whose Family group has [familyRows]. */
    fun of(familyRows: List<FamilyRow>): Flow<SettingsGlance> {
        fun <T> ifShown(
            row: FamilyRow,
            state: Flow<LoadState<T>>,
        ): Flow<T?> = if (row in familyRows) state.loaded() else flowOf(null)

        val own =
            combine(
                notifications.settings.loaded(),
                signInMethods.methods.loaded(),
                sessions.sessions.loaded(),
            ) { settings, methods, devices ->
                SettingsGlance(notifications = settings, signInMethods = methods, devices = devices?.size)
            }
        return combine(
            own,
            ifShown(FamilyRow.Members, admin.members),
            ifShown(FamilyRow.Backups, backups.status),
            ifShown(FamilyRow.Updates, updates.overview),
        ) { glance, members, backups, updates ->
            glance.copy(members = members?.size, backups = backups, updates = updates)
        }
    }

    /** Pull to refresh. */
    suspend fun refresh(familyRows: List<FamilyRow>) =
        coroutineScope {
            launch { notifications.refresh() }
            launch { signInMethods.refresh() }
            launch { sessions.refresh() }
            if (FamilyRow.Members in familyRows) launch { admin.refreshMembers() }
            if (FamilyRow.Backups in familyRows) launch { backups.refresh() }
            if (FamilyRow.Updates in familyRows) launch { updates.refresh() }
        }

    private fun <T> Flow<LoadState<T>>.loaded(): Flow<T?> = map { (it as? LoadState.Content)?.data }
}
