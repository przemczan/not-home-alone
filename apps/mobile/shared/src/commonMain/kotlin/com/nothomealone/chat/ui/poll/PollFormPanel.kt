package com.nothomealone.chat.ui.poll

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.chat.data.PollChoice
import com.nothomealone.chat.data.PollKind
import com.nothomealone.chat.data.PollLimits
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_poll_form_add_days_with_times
import com.nothomealone.resources.chat_poll_form_add_text
import com.nothomealone.resources.chat_poll_form_full
import com.nothomealone.resources.chat_poll_form_hint
import com.nothomealone.resources.chat_poll_form_kind
import com.nothomealone.resources.chat_poll_form_kinds_days
import com.nothomealone.resources.chat_poll_form_kinds_days_with_times
import com.nothomealone.resources.chat_poll_form_kinds_text
import com.nothomealone.resources.chat_poll_form_needs_days
import com.nothomealone.resources.chat_poll_form_needs_options
import com.nothomealone.resources.chat_poll_form_needs_question
import com.nothomealone.resources.chat_poll_form_needs_times
import com.nothomealone.resources.chat_poll_form_options
import com.nothomealone.resources.chat_poll_form_pick_days
import com.nothomealone.resources.chat_poll_form_question_hint
import com.nothomealone.resources.chat_poll_form_remove
import com.nothomealone.resources.chat_poll_form_send
import com.nothomealone.resources.chat_poll_form_several
import com.nothomealone.resources.chat_poll_form_several_hint
import com.nothomealone.resources.chat_poll_form_twice
import com.nothomealone.resources.chat_poll_new
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_x
import com.nothomealone.ui.components.AddLineRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * The new poll's [form] in the dock's panel: the question, what the options are, the options, and whether a member may
 * choose several. An option's words, the days, and a day with its time open in panels over it. With changes it asks
 * before it closes. "Send the poll" calls [onSend], which checks the form.
 */
@Composable
internal fun pollFormPanel(
    form: PollForm,
    today: LocalDate,
    onSend: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    form.picker?.let { return pollPickerPanel(it, form, today) }
    val startsEmpty = remember(form) { !form.hasChanges }
    return DockPanel(
        key = "poll-form",
        title = stringResource(Res.string.chat_poll_new),
        onClose = onClose,
        hasUnsavedChanges = form.hasChanges,
        scroll = form.scroll,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.chat_poll_form_send),
                onClick = onSend,
                busy = form.sending,
                modifier = Modifier.testTag("poll-form-send"),
            )
        },
    ) {
        PanelNameField(
            state = form.question,
            placeholder = stringResource(Res.string.chat_poll_form_question_hint),
            maxLength = PollLimits.QUESTION_MAX_LENGTH,
            focusOnOpen = startsEmpty,
            wraps = true,
            modifier = Modifier.testTag("poll-form-question"),
        )
        if (form.needsQuestion) PanelError(stringResource(Res.string.chat_poll_form_needs_question))
        KindOfOptions(form)
        PanelLabel(
            stringResource(Res.string.chat_poll_form_options),
            value =
                form.options.size
                    .takeIf { it > 0 }
                    ?.toString(),
        )
        form.options.forEachIndexed { index, choice -> OptionLine(form, index, pollChoiceText(choice, today)) }
        AddOption(form)
        form.optionsError?.let { PanelError(stringResource(optionsErrorText(it, form.kind))) }
        OptionSwitchRow(
            text = stringResource(Res.string.chat_poll_form_several),
            supporting = stringResource(Res.string.chat_poll_form_several_hint),
            icon = Res.drawable.ic_list_checks,
            checked = form.several,
            onCheckedChange = form::onSeveral,
        )
        PanelHint(stringResource(Res.string.chat_poll_form_hint))
    }
}

@Composable
private fun KindOfOptions(form: PollForm) {
    val label = stringResource(Res.string.chat_poll_form_kind)
    val names = PollKind.entries.associateWith { stringResource(kindName(it)) }
    SegmentedControl(
        options = PollKind.entries,
        selected = form.kind,
        onSelectedChange = form::onKind,
        optionLabel = names::getValue,
        modifier = Modifier.semantics { contentDescription = label },
    )
}

/** One option: a tap changes it, its cross takes it out. */
@Composable
private fun OptionLine(
    form: PollForm,
    index: Int,
    text: String,
) {
    ScreenRow(
        title = text,
        wrap = true,
        lead = {
            if (form.options[index] is PollChoice.Words) {
                Text(text = (index + 1).toString(), style = NhaTheme.typography.body, color = NhaTheme.colors.mutedForeground)
            } else {
                Icon(icon = Res.drawable.ic_calendar, contentDescription = null)
            }
        },
        trailing = {
            IconButton(
                icon = Res.drawable.ic_x,
                contentDescription = stringResource(Res.string.chat_poll_form_remove, (index + 1).toString()),
                onClick = { form.remove(index) },
            )
        },
        onClick = { form.openOption(index) },
    )
}

/** What adds an option: a line to type on, or the row that opens a calendar. A full poll says so instead. */
@Composable
private fun AddOption(form: PollForm) {
    when {
        // The days are picked together, so a full set can still be changed there.
        form.kind == PollKind.Days -> {
            OptionRow(
                text = stringResource(Res.string.chat_poll_form_pick_days),
                icon = Res.drawable.ic_plus,
                onClick = { form.picker = PollFormPicker.Days },
            )
        }

        form.full -> {
            PanelHint(stringResource(Res.string.chat_poll_form_full, PollLimits.OPTIONS_MAX.toString()))
        }

        form.kind == PollKind.Text -> {
            val add = stringResource(Res.string.chat_poll_form_add_text)
            AddLineRow(
                state = form.newOption,
                placeholder = add,
                addLabel = add,
                onAdd = form::addText,
                maxLength = PollLimits.OPTION_MAX_LENGTH,
                modifier = Modifier.testTag("poll-form-add"),
            )
        }

        else -> {
            OptionRow(
                text = stringResource(Res.string.chat_poll_form_add_days_with_times),
                icon = Res.drawable.ic_plus,
                onClick = { form.picker = PollFormPicker.DayAndTime(index = null) },
            )
        }
    }
}

private fun kindName(kind: PollKind): StringResource =
    when (kind) {
        PollKind.Text -> Res.string.chat_poll_form_kinds_text
        PollKind.Days -> Res.string.chat_poll_form_kinds_days
        PollKind.DaysWithTimes -> Res.string.chat_poll_form_kinds_days_with_times
    }

private fun optionsErrorText(
    error: PollOptionsError,
    kind: PollKind,
): StringResource =
    when (error) {
        PollOptionsError.Twice -> {
            Res.string.chat_poll_form_twice
        }

        PollOptionsError.TooFew -> {
            when (kind) {
                PollKind.Text -> Res.string.chat_poll_form_needs_options
                PollKind.Days -> Res.string.chat_poll_form_needs_days
                PollKind.DaysWithTimes -> Res.string.chat_poll_form_needs_times
            }
        }
    }
