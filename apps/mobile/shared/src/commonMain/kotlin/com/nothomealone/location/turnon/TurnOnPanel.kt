package com.nothomealone.location.turnon

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.location.connections.integrationsLearnText
import com.nothomealone.location.connections.integrationsWhoText
import com.nothomealone.location.data.TemporaryShare
import com.nothomealone.location.sharing.MemberAvatar
import com.nothomealone.location.sharing.failureText
import com.nothomealone.location.sharing.namesOf
import com.nothomealone.location.sharing.toggled
import com.nothomealone.location.ui.untilText
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_check
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_timer
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_location_switch_turn_on_choose_people
import com.nothomealone.resources.location_location_switch_turn_on_chosen_before
import com.nothomealone.resources.location_location_switch_turn_on_confirm
import com.nothomealone.resources.location_location_switch_turn_on_ends_pause
import com.nothomealone.resources.location_location_switch_turn_on_nobody
import com.nothomealone.resources.location_location_switch_turn_on_nobody_body
import com.nothomealone.resources.location_location_switch_turn_on_nobody_ends_shares
import com.nothomealone.resources.location_location_switch_turn_on_nobody_not_added
import com.nothomealone.resources.location_location_switch_turn_on_nobody_older_yes
import com.nothomealone.resources.location_location_switch_turn_on_not_now
import com.nothomealone.resources.location_location_switch_turn_on_now
import com.nothomealone.resources.location_location_switch_turn_on_only
import com.nothomealone.resources.location_location_switch_turn_on_only_until
import com.nothomealone.resources.location_location_switch_turn_on_only_until_stopped
import com.nothomealone.resources.location_location_switch_turn_on_others_before
import com.nothomealone.resources.location_location_switch_turn_on_paused
import com.nothomealone.resources.location_location_switch_turn_on_person
import com.nothomealone.resources.location_location_switch_turn_on_reminder
import com.nothomealone.resources.location_location_switch_turn_on_reminder_paused
import com.nothomealone.resources.location_location_switch_turn_on_start_again_both
import com.nothomealone.resources.location_location_switch_turn_on_start_again_integrations
import com.nothomealone.resources.location_location_switch_turn_on_start_again_reminders
import com.nothomealone.resources.location_location_switch_turn_on_title
import com.nothomealone.resources.location_location_switch_turn_on_title_integrations
import com.nothomealone.resources.location_location_switch_turn_on_title_share
import com.nothomealone.resources.location_location_switch_turn_on_until
import com.nothomealone.resources.location_location_switch_turn_on_until_stopped
import com.nothomealone.resources.location_location_switch_turn_on_who_will_see
import com.nothomealone.resources.location_phone_turn_on_check_in
import com.nothomealone.resources.location_phone_turn_on_confirm_check_in
import com.nothomealone.resources.location_phone_turn_on_title_check_in
import com.nothomealone.resources.location_sharing_load_failed
import com.nothomealone.resources.location_your_location_nobody_sees
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.PickRow
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** What the question's controls do: the screens wire them; tests pass only those they follow. */
class TurnOnActions(
    /** "Try again" when the member's sharing couldn't load. */
    val onRetry: () -> Unit = {},
    val onPick: (TurnOnChoice) -> Unit = {},
    val onChoosePeople: (WhoWillSee) -> Unit = {},
    val onTurnOn: () -> Unit = {},
    /** "Not now", and Back: nothing is saved. */
    val onNotNow: () -> Unit = {},
)

/**
 * The question on a phone that allows location already: why, who will see the member, and "Turn on"
 * (docs/location/decisions/0012-one-location-switch.md#turning-on). Any other phone asks it in the first step of the
 * permission set-up, under the disclosure.
 */
@Composable
internal fun turnOnPanel(
    uiState: TurnOnUiState,
    busy: Boolean,
    failure: Exception?,
    timeZone: TimeZone,
    actions: TurnOnActions,
): DockPanel {
    val title = stringResource(titleOf(uiState.turnOnFor))
    return DockPanel(
        key = "turn-on-location",
        title = title,
        onClose = actions.onNotNow,
        row = {
            DockButtonRow(
                text = stringResource(confirmOf(uiState.turnOnFor)),
                icon = if (uiState.turnOnFor is TurnOnFor.CheckIn) Res.drawable.ic_map_pin_check else Res.drawable.ic_map_pin,
                enabled = uiState.whoWillSee != null,
                busy = busy,
                onClick = actions.onTurnOn,
                choices = listOf(DockChoice(stringResource(Res.string.location_location_switch_turn_on_not_now), actions.onNotNow)),
            )
        },
    ) {
        PanelTitle(title)
        uiState.question?.let { question ->
            val why = whyText(question, uiState.whoWillSee ?: WhoWillSee(), timeZone)
            if (why.isNotEmpty()) PanelText(why)
        }
        WhoWillSeeRows(uiState, timeZone, actions)
        failure?.let { PanelError(stringResource(failureText(it))) }
    }
}

private fun titleOf(turnOnFor: TurnOnFor) =
    when (turnOnFor) {
        TurnOnFor.Integrations -> Res.string.location_location_switch_turn_on_title_integrations
        is TurnOnFor.Share -> Res.string.location_location_switch_turn_on_title_share
        is TurnOnFor.CheckIn -> Res.string.location_phone_turn_on_title_check_in
        else -> Res.string.location_location_switch_turn_on_title
    }

private fun confirmOf(turnOnFor: TurnOnFor) =
    if (turnOnFor is TurnOnFor.CheckIn) {
        Res.string.location_phone_turn_on_confirm_check_in
    } else {
        Res.string.location_location_switch_turn_on_confirm
    }

/** What the member turns it on for, that a pause ends, and what works again with it. */
@Composable
private fun whyText(
    question: TurnOnQuestion,
    whoWillSee: WhoWillSee,
    timeZone: TimeZone,
): String {
    val pausedUntil = question.asked.pausedUntil
    val paused =
        pausedUntil?.let {
            stringResource(Res.string.location_location_switch_turn_on_paused, untilText(it, question.asked.now, timeZone))
        }
    return when (val turnOnFor = question.turnOnFor) {
        is TurnOnFor.Reminder -> {
            stringResource(
                if (paused == null) {
                    Res.string.location_location_switch_turn_on_reminder
                } else {
                    Res.string.location_location_switch_turn_on_reminder_paused
                },
                turnOnFor.text,
            )
        }

        TurnOnFor.Integrations -> {
            question.integrations?.let { "${integrationsLearnText(it)} ${integrationsWhoText(it)}" }.orEmpty()
        }

        is TurnOnFor.Person -> {
            seesOnlyWhileOnText(question.membersOf(listOf(turnOnFor.memberId)))
        }

        is TurnOnFor.Share -> {
            if (paused == null) {
                seesOnlyWhileOnText(question.membersOf(turnOnFor.memberIds))
            } else {
                "$paused ${stringResource(Res.string.location_location_switch_turn_on_ends_pause)}"
            }
        }

        is TurnOnFor.CheckIn -> {
            val told = question.membersOf(turnOnFor.memberIds)
            listOfNotNull(paused, pluralStringResource(Res.plurals.location_phone_turn_on_check_in, told.size, namesOf(told)))
                .joinToString(" ")
        }

        TurnOnFor.Switch -> {
            listOfNotNull(paused, question.usesWhen(whoWillSee.someone).text(startAgain)).joinToString(" ")
        }
    }
}

@Composable
private fun seesOnlyWhileOnText(members: List<Member>): String =
    pluralStringResource(Res.plurals.location_location_switch_turn_on_person, members.size, namesOf(members))

private val startAgain =
    LocationUsesWords(
        both = Res.plurals.location_location_switch_turn_on_start_again_both,
        reminders = Res.plurals.location_location_switch_turn_on_start_again_reminders,
        integrations = Res.string.location_location_switch_turn_on_start_again_integrations,
    )

/** Who will see the member: the ways offered, or once "Choose people" is tapped, each of them one by one. */
@Composable
internal fun WhoWillSeeRows(
    uiState: TurnOnUiState,
    timeZone: TimeZone,
    actions: TurnOnActions,
) {
    val question = uiState.question
    if (question == null) {
        if (uiState.loadFailed) {
            PanelText(stringResource(Res.string.location_sharing_load_failed))
            OptionRow(stringResource(Res.string.mobile_states_try_again), Res.drawable.ic_refresh_cw, onClick = actions.onRetry)
        } else {
            PartLoading()
        }
        return
    }
    PanelLabel(stringResource(Res.string.location_location_switch_turn_on_who_will_see))
    val chosen = uiState.chosenOneByOne
    if (chosen != null) {
        PeopleRows(question, chosen, timeZone, actions.onChoosePeople)
        return
    }
    val picked = uiState.picked ?: question.pickedFirst
    question.choices.forEach { choice ->
        val members = question.seeing(choice)
        PickRow(
            text = choiceTitle(question, choice, members, timeZone),
            supporting = choiceDetail(question, choice, timeZone),
            picked = choice == picked,
            onPick = { actions.onPick(choice) },
            lead = {
                val only = members.singleOrNull()
                when {
                    only != null -> MemberAvatar(only, AvatarSize.Sm)
                    members.isEmpty() -> LeadTile(Res.drawable.ic_eye_off)
                    else -> LeadTile(Res.drawable.ic_users)
                }
            },
            modifier = Modifier.testTag("location-turn-on-${choice.name}"),
            wrap = true,
        )
    }
    if (question.asked.others.isNotEmpty()) {
        OptionRow(
            text = stringResource(Res.string.location_location_switch_turn_on_choose_people),
            icon = Res.drawable.ic_plus,
            onClick = { actions.onChoosePeople(question.whoWillSee(picked)) },
        )
    }
}

/** Each member, then each "Share for a while" as one row, as it goes on or ends whole. */
@Composable
private fun PeopleRows(
    question: TurnOnQuestion,
    chosen: WhoWillSee,
    timeZone: TimeZone,
    onChange: (WhoWillSee) -> Unit,
) {
    question.asked.others.forEach { member ->
        val on = member.id in chosen.memberIds
        PickRow(
            text = member.displayName,
            picked = on,
            onPick = { onChange(chosen.copy(memberIds = toggled(chosen.memberIds, member.id, !on))) },
            lead = { MemberAvatar(member, AvatarSize.Sm) },
            modifier = Modifier.testTag("location-turn-on-person-${member.id}"),
        )
    }
    (question.turnOnFor as? TurnOnFor.Share)?.let { share ->
        ShareRow(untilText(question, share.memberIds, share.until, timeZone), chosen.startsShare) {
            onChange(chosen.copy(startsShare = !chosen.startsShare))
        }
    }
    question.asked.temporaryShares.forEach { share ->
        val on = share.id in chosen.temporaryShareIds
        ShareRow(untilText(question, share.memberIds, share.until, timeZone), on) {
            onChange(chosen.copy(temporaryShareIds = toggled(chosen.temporaryShareIds, share.id, !on)))
        }
    }
    if (!chosen.someone) PanelHint(stringResource(Res.string.location_your_location_nobody_sees))
}

@Composable
private fun ShareRow(
    text: String,
    picked: Boolean,
    onPick: () -> Unit,
) = PickRow(text = text, picked = picked, onPick = onPick, lead = { LeadTile(Res.drawable.ic_timer) }, wrap = true)

@Composable
private fun choiceTitle(
    question: TurnOnQuestion,
    choice: TurnOnChoice,
    members: List<Member>,
    timeZone: TimeZone,
): String {
    val names = namesOf(members)
    val share = question.turnOnFor as? TurnOnFor.Share
    val until = share?.until
    return when {
        choice == TurnOnChoice.Nobody -> {
            stringResource(Res.string.location_location_switch_turn_on_nobody)
        }

        choice == TurnOnChoice.Earlier -> {
            names
        }

        share == null -> {
            stringResource(Res.string.location_location_switch_turn_on_only, names)
        }

        until == null -> {
            stringResource(Res.string.location_location_switch_turn_on_only_until_stopped, names)
        }

        else -> {
            stringResource(
                Res.string.location_location_switch_turn_on_only_until,
                names,
                untilText(until, question.asked.now, timeZone),
            )
        }
    }
}

@Composable
private fun choiceDetail(
    question: TurnOnQuestion,
    choice: TurnOnChoice,
    timeZone: TimeZone,
): String? =
    when (choice) {
        TurnOnChoice.Only -> null
        TurnOnChoice.Nobody -> nobodyDetail(question)
        TurnOnChoice.Earlier -> earlierDetail(question, timeZone)
    }

/** Whom this is for and each "Share for a while" with its end, then that the others were chosen before. */
@Composable
private fun earlierDetail(
    question: TurnOnQuestion,
    timeZone: TimeZone,
): String {
    val asked = question.asked
    val person = question.turnOnFor as? TurnOnFor.Person
    val share = question.turnOnFor as? TurnOnFor.Share
    val now =
        person?.let { stringResource(Res.string.location_location_switch_turn_on_now, namesOf(question.membersOf(listOf(it.memberId)))) }
    val started = share?.let { untilText(question, it.memberIds, it.until, timeZone) }
    val running = asked.temporaryShares.map { untilText(question, it.memberIds, it.until, timeZone) }
    val named = listOfNotNull(now, started) + running
    if (named.isEmpty()) return stringResource(Res.string.location_location_switch_turn_on_chosen_before)
    val others = if (asked.chosen.isEmpty()) null else stringResource(Res.string.location_location_switch_turn_on_others_before)
    return (named + listOfNotNull(others)).joinToString(SENTENCE_SEPARATOR)
}

/** Who isn't added and whose share ends, or else what goes on working: an older yes to integrations doesn't. */
@Composable
private fun nobodyDetail(question: TurnOnQuestion): String {
    val new = question.newMembers
    val ending = question.membersOf(question.asked.temporaryShares.flatMap(TemporaryShare::memberIds))
    val notAdded =
        if (new.isEmpty()) {
            null
        } else {
            pluralStringResource(
                Res.plurals.location_location_switch_turn_on_nobody_not_added,
                new.size,
                namesOf(new),
            )
        }
    val ends =
        if (ending.isEmpty()) null else stringResource(Res.string.location_location_switch_turn_on_nobody_ends_shares, namesOf(ending))
    val lines = listOfNotNull(notAdded, ends)
    if (lines.isNotEmpty()) return lines.joinToString(SENTENCE_SEPARATOR)
    val integrationsStop =
        question.turnOnFor != TurnOnFor.Integrations &&
            question.usesWhen(someoneSees = true).integrations &&
            !question.usesWhen(someoneSees = false).integrations
    return stringResource(
        if (integrationsStop) {
            Res.string.location_location_switch_turn_on_nobody_older_yes
        } else {
            Res.string.location_location_switch_turn_on_nobody_body
        },
    )
}

/** "Ola until 12:00", or "Ola until you stop". */
@Composable
private fun untilText(
    question: TurnOnQuestion,
    memberIds: List<String>,
    until: Instant?,
    timeZone: TimeZone,
): String {
    val names = namesOf(question.membersOf(memberIds))
    if (until == null) return stringResource(Res.string.location_location_switch_turn_on_until_stopped, names)
    return stringResource(Res.string.location_location_switch_turn_on_until, names, untilText(until, question.asked.now, timeZone))
}

/** Whom this is for, when it is for someone. */
private val TurnOnQuestion.newMembers: List<Member>
    get() =
        when (val turnOnFor = turnOnFor) {
            is TurnOnFor.Person -> membersOf(listOf(turnOnFor.memberId))
            is TurnOnFor.Share -> membersOf(turnOnFor.memberIds)
            else -> emptyList()
        }

private fun TurnOnQuestion.seeing(choice: TurnOnChoice): List<Member> =
    when (choice) {
        TurnOnChoice.Earlier -> (newMembers + asked.seeing).distinct()
        TurnOnChoice.Only -> newMembers
        TurnOnChoice.Nobody -> emptyList()
    }

private fun TurnOnQuestion.membersOf(ids: List<String>): List<Member> = asked.others.filter { it.id in ids }

private const val SENTENCE_SEPARATOR = ". "
