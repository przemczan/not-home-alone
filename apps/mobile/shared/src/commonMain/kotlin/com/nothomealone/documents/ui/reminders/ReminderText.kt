package com.nothomealone.documents.ui.reminders

import androidx.compose.runtime.Composable
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.data.ReminderChoice
import com.nothomealone.documents.ui.listed
import com.nothomealone.documents.ui.name
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_mobile_document_reminds
import com.nothomealone.resources.documents_reminders_choices_1_day
import com.nothomealone.resources.documents_reminders_choices_1_month
import com.nothomealone.resources.documents_reminders_choices_1_week
import com.nothomealone.resources.documents_reminders_choices_2_months
import com.nothomealone.resources.documents_reminders_choices_2_weeks
import com.nothomealone.resources.documents_reminders_choices_3_days
import com.nothomealone.resources.documents_reminders_choices_3_months
import com.nothomealone.resources.documents_reminders_choices_6_months
import com.nothomealone.resources.documents_reminders_choices_on_the_day
import com.nothomealone.resources.documents_reminders_reminds_nobody
import com.nothomealone.resources.documents_reminders_summary
import com.nothomealone.resources.documents_reminders_you
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

internal val ReminderChoice.label: StringResource
    get() =
        when (this) {
            ReminderChoice.OnTheDay -> Res.string.documents_reminders_choices_on_the_day
            ReminderChoice.OneDay -> Res.string.documents_reminders_choices_1_day
            ReminderChoice.ThreeDays -> Res.string.documents_reminders_choices_3_days
            ReminderChoice.OneWeek -> Res.string.documents_reminders_choices_1_week
            ReminderChoice.TwoWeeks -> Res.string.documents_reminders_choices_2_weeks
            ReminderChoice.OneMonth -> Res.string.documents_reminders_choices_1_month
            ReminderChoice.TwoMonths -> Res.string.documents_reminders_choices_2_months
            ReminderChoice.ThreeMonths -> Res.string.documents_reminders_choices_3_months
            ReminderChoice.SixMonths -> Res.string.documents_reminders_choices_6_months
        }

/** When it reminds, the earliest reminder first: "1 month and 1 week before · On the day". */
@Composable
internal fun reminderTimesText(times: List<ReminderChoice>): String {
    val before = times.filter { it != ReminderChoice.OnTheDay }.sortedDescending().map { stringResource(it.label) }
    return listOfNotNull(
        listed(before).ifEmpty { null }?.let { stringResource(Res.string.documents_reminders_summary, it) },
        stringResource(ReminderChoice.OnTheDay.label).takeIf { ReminderChoice.OnTheDay in times },
    ).joinToString(" · ")
}

/** Whom it reminds: its owner and those picked, the member first, without those who can't see it now. */
@Composable
internal fun remindedText(
    document: FamilyDocument,
    people: DocumentPeople,
): String {
    val reminded =
        (listOf(document.summary.ownerId) + document.remindedMemberIds)
            .map(people::person)
            .filter { !it.removed && it.hasAccess }
            .sortedByDescending { it.isYou }
    if (reminded.isEmpty()) return stringResource(Res.string.documents_reminders_reminds_nobody)
    val names = reminded.map { if (it.isYou) stringResource(Res.string.documents_reminders_you) else it.name }
    return stringResource(Res.string.documents_mobile_document_reminds, listed(names))
}
