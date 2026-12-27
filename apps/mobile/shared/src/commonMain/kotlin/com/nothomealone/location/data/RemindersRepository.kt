package com.nothomealone.location.data

import com.nothomealone.api.models.SetOwnLocationForRemindersRequest
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.Flow

/**
 * The caller's own reminders at a place (docs/location/reminders.md) through the QueryCache. Each change loads the list
 * again, whose groups and reasons are the server's to say, and fails as the generated API does.
 */
interface RemindersRepository {
    val reminders: Flow<LoadState<ReminderList>>

    suspend fun refresh()

    /** Adds [draft]; answers it as the server keeps it, with why it can't work yet. */
    suspend fun add(draft: ReminderDraft): Reminder

    suspend fun change(
        reminderId: String,
        changes: ReminderChanges,
    ): Reminder

    /** Deletes [reminderId], or clears one that came; [restore] undoes it for a day. */
    suspend fun delete(reminderId: String)

    suspend fun restore(reminderId: String): Reminder

    /** Sets one that came once more, from now on. */
    suspend fun setAgain(reminderId: String): Reminder

    /** Turns "Use my location for my own reminders" [on] or off. */
    suspend fun useOwnLocation(on: Boolean): OwnLocationForReminders
}

class ApiRemindersRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    /** After each change: the phone may have to start sending for the reminders, or stop. */
    private val onChanged: () -> Unit,
) : RemindersRepository {
    override val reminders: Flow<LoadState<ReminderList>> =
        queryCache.observe(LocationQueries.REMINDERS) {
            signedInApi
                .api()
                .listLocationReminders()
                .body()
                .toReminderList()
        }

    override suspend fun refresh() = queryCache.refresh(LocationQueries.REMINDERS)

    override suspend fun add(draft: ReminderDraft): Reminder =
        changing {
            signedInApi
                .api()
                .addLocationReminder(draft.toRequest())
                .body()
                .toReminder()
        }

    override suspend fun change(
        reminderId: String,
        changes: ReminderChanges,
    ): Reminder =
        changing {
            signedInApi
                .api(::RemindersApi)
                .changeReminder(reminderId, changeReminderBody(changes))
                .body()
                .toReminder()
        }

    override suspend fun delete(reminderId: String) =
        changing<Unit> {
            signedInApi.api().deleteLocationReminder(reminderId)
        }

    override suspend fun restore(reminderId: String): Reminder =
        changing {
            signedInApi
                .api()
                .restoreLocationReminder(reminderId)
                .body()
                .toReminder()
        }

    override suspend fun setAgain(reminderId: String): Reminder =
        changing {
            signedInApi
                .api()
                .setLocationReminderAgain(reminderId)
                .body()
                .toReminder()
        }

    override suspend fun useOwnLocation(on: Boolean): OwnLocationForReminders =
        changing {
            signedInApi
                .api()
                .setOwnLocationForReminders(SetOwnLocationForRemindersRequest(on))
                .body()
                .toOwnLocation()
        }

    private suspend fun <T> changing(change: suspend () -> T): T =
        change().also {
            queryCache.invalidate(LocationQueries.REMINDERS)
            onChanged()
        }
}
