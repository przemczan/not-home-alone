package com.nothomealone.location.reminders

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.OwnLocationForReminders
import com.nothomealone.location.data.Reminder
import com.nothomealone.location.data.ReminderChanges
import com.nothomealone.location.data.ReminderDraft
import com.nothomealone.location.data.ReminderGroup
import com.nothomealone.location.data.ReminderList
import com.nothomealone.location.data.ReminderMoment
import com.nothomealone.location.data.ReminderNotWorking
import com.nothomealone.location.data.ReminderPlace
import com.nothomealone.location.data.ReminderRepeat
import com.nothomealone.location.data.RemindersRepository
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.sharing.YourSharing
import kotlinx.coroutines.flow.MutableStateFlow

/** Buy milk, Anna's own, when she arrives at Home. */
val buyMilk =
    Reminder(
        id = "r1",
        text = "Buy milk",
        memberId = LocationStates.anna.id,
        moment = ReminderMoment.Arrive,
        place = ReminderPlace.Saved(LocationStates.HOME_ID),
        repeat = ReminderRepeat.Once,
        link = null,
        group = ReminderGroup.Set,
        setAt = LocationStates.NOW,
        lastCameAt = null,
        notWorking = null,
    )

/** Anna's own location by [settings]; as they are, from a server older than the one location switch. */
fun annasLocation(settings: SharingSettings = LocationStates.annasSharing): YourSharing =
    YourSharing(
        me = LocationStates.annaSignedIn,
        settings = settings,
        others = LocationStates.family.filter { it.id != LocationStates.anna.id },
        canEdit = true,
        now = LocationStates.NOW,
    )

/** Anna's one location switch, off and paused until 18:00. */
val annaOff = annasLocation(LocationStates.annasSharing.copy(location = LocationSwitch.Off, stopped = true))
val annaPaused = annasLocation(LocationStates.annasPause.copy(location = LocationSwitch.Paused))

/** Anna's phone sends her location for [buyMilk]. */
val sendingForOwnReminders =
    RemindersUiState(
        reminders =
            LoadState.Content(
                ReminderList(listOf(buyMilk), OwnLocationForReminders(on = true, blockedBy = null)),
                LocationStates.LOADED_AT,
            ),
        family = ReminderFamily(meId = LocationStates.anna.id, canEdit = true, yourLocation = annasLocation()),
        canSend = true,
    )

/** A [RemindersRepository] the tests drive: each change is recorded as a line in [calls], or throws [failure]. */
class FakeRemindersRepository(
    reminders: List<Reminder> = listOf(buyMilk),
    ownLocation: OwnLocationForReminders = OwnLocationForReminders(on = false, blockedBy = null),
) : RemindersRepository {
    override val reminders =
        MutableStateFlow<LoadState<ReminderList>>(LoadState.Content(ReminderList(reminders, ownLocation), LocationStates.LOADED_AT))

    val calls = mutableListOf<String>()

    /** What every change throws while set. */
    var failure: Exception? = null

    /** Why the server says a reminder can't work, for each it answers. */
    var answersNotWorking: ReminderNotWorking? = null

    override suspend fun refresh() {
        calls += "refresh"
    }

    override suspend fun add(draft: ReminderDraft): Reminder =
        answer("add ${draft.text}") {
            buyMilk.copy(
                id = "new",
                text = draft.text,
                memberId = draft.memberId,
                moment = draft.moment,
                place = draft.place,
                repeat = draft.repeat,
            )
        }

    override suspend fun change(
        reminderId: String,
        changes: ReminderChanges,
    ): Reminder = answer("change $reminderId $changes") { buyMilk.copy(id = reminderId) }

    override suspend fun delete(reminderId: String) {
        answer("delete $reminderId") { buyMilk }
    }

    override suspend fun restore(reminderId: String): Reminder = answer("restore $reminderId") { buyMilk.copy(id = reminderId) }

    override suspend fun setAgain(reminderId: String): Reminder = answer("set again $reminderId") { buyMilk.copy(id = reminderId) }

    override suspend fun useOwnLocation(on: Boolean): OwnLocationForReminders {
        answer("use own location $on") { buyMilk }
        return OwnLocationForReminders(on, blockedBy = null)
    }

    private fun answer(
        call: String,
        reminder: () -> Reminder,
    ): Reminder {
        failure?.let { throw it }
        calls += call
        return reminder().copy(notWorking = answersNotWorking)
    }
}
