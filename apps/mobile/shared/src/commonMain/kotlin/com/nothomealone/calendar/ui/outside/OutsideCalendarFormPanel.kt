package com.nothomealone.calendar.ui.outside

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.nothomealone.calendar.data.OUTSIDE_CALENDAR_NAME_MAX_LENGTH
import com.nothomealone.profile.colourName
import com.nothomealone.profile.memberColours
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_outside_discard_confirm
import com.nothomealone.resources.calendar_outside_discard_keep
import com.nothomealone.resources.calendar_outside_discard_text
import com.nothomealone.resources.calendar_outside_discard_title
import com.nothomealone.resources.calendar_outside_form_add
import com.nothomealone.resources.calendar_outside_form_changes_for_family
import com.nothomealone.resources.calendar_outside_form_changes_for_you
import com.nothomealone.resources.calendar_outside_form_colour
import com.nothomealone.resources.calendar_outside_form_family
import com.nothomealone.resources.calendar_outside_form_family_hint
import com.nothomealone.resources.calendar_outside_form_link
import com.nothomealone.resources.calendar_outside_form_link_hint
import com.nothomealone.resources.calendar_outside_form_link_missing
import com.nothomealone.resources.calendar_outside_form_link_placeholder
import com.nothomealone.resources.calendar_outside_form_link_secret
import com.nothomealone.resources.calendar_outside_form_name
import com.nothomealone.resources.calendar_outside_form_name_missing
import com.nothomealone.resources.calendar_outside_form_only_me
import com.nothomealone.resources.calendar_outside_form_only_me_hint
import com.nothomealone.resources.calendar_outside_form_replace_hint
import com.nothomealone.resources.calendar_outside_form_replace_secret
import com.nothomealone.resources.calendar_outside_form_save
import com.nothomealone.resources.calendar_outside_form_who_sees
import com.nothomealone.resources.calendar_outside_panel_replace_link
import com.nothomealone.resources.calendar_outside_refused_link
import com.nothomealone.resources.calendar_outside_refused_too_many
import com.nothomealone.resources.calendar_outside_refused_too_many_title
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_link
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.ColourTile
import com.nothomealone.ui.components.ColourTiles
import com.nothomealone.ui.components.DiscardWords
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.coroutines.flow.drop
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** The form of [form]'s kind: a new calendar's, one's name and colour, or its new link. A changed one asks before it closes. */
@Composable
internal fun outsideCalendarFormPanel(
    form: OutsideCalendarForm,
    sending: Boolean,
    actions: OutsideCalendarsPanelActions,
): DockPanel {
    // What was wrong is about what was typed then.
    LaunchedEffect(form) {
        snapshotFlow { form.name.text.toString() to form.link.text.toString() }.drop(1).collect { form.problem = null }
    }
    val adds = form.kind == OutsideCalendarFormKind.Add
    val act = stringResource(actText(form.kind))
    return DockPanel(
        key = form,
        title = act,
        onClose = actions.onClose,
        hasUnsavedChanges = form.hasChanges,
        discard = if (adds) discardWords() else null,
        fullHeight = adds,
        row = { DockButtonRow(text = act, onClick = actions.onSend, busy = sending, modifier = Modifier.testTag("outside-form-send")) },
    ) {
        when (val kind = form.kind) {
            OutsideCalendarFormKind.Add -> {
                if (form.problem == OutsideCalendarFormProblem.TooManyCalendars) TooManyCalendars()
                NameField(form, focusOnOpen = true)
                LinkField(form, onDone = null)
                PanelHint(
                    listOfNotNull(
                        stringResource(Res.string.calendar_outside_form_link_hint).takeIf { form.link.text.isEmpty() },
                        stringResource(Res.string.calendar_outside_form_link_secret),
                    ).joinToString(" "),
                )
                Colours(form)
                WhoSees(form)
            }

            is OutsideCalendarFormKind.Edit -> {
                NameField(form, focusOnOpen = false)
                Colours(form)
                PanelHint(
                    stringResource(
                        if (kind.calendar.private) {
                            Res.string.calendar_outside_form_changes_for_you
                        } else {
                            Res.string.calendar_outside_form_changes_for_family
                        },
                    ),
                )
            }

            is OutsideCalendarFormKind.ReplaceLink -> {
                PanelTitle(title = act, supporting = kind.calendar.name)
                LinkField(form, focusOnOpen = true, onDone = actions.onSend)
                PanelHint(
                    listOfNotNull(
                        stringResource(Res.string.calendar_outside_form_replace_hint).takeIf { kind.calendar.lastUpdatedAt != null },
                        stringResource(Res.string.calendar_outside_form_replace_secret),
                    ).joinToString(" "),
                )
            }
        }
    }
}

private fun actText(kind: OutsideCalendarFormKind): StringResource =
    when (kind) {
        OutsideCalendarFormKind.Add -> Res.string.calendar_outside_form_add
        is OutsideCalendarFormKind.Edit -> Res.string.calendar_outside_form_save
        is OutsideCalendarFormKind.ReplaceLink -> Res.string.calendar_outside_panel_replace_link
    }

@Composable
private fun discardWords(): DiscardWords =
    DiscardWords(
        title = stringResource(Res.string.calendar_outside_discard_title),
        text = stringResource(Res.string.calendar_outside_discard_text),
        act = stringResource(Res.string.calendar_outside_discard_confirm),
        keep = stringResource(Res.string.calendar_outside_discard_keep),
    )

/** Others' private calendars count too, so a member who sees fewer can be refused. */
@Composable
private fun TooManyCalendars() =
    CalloutRow(
        title = stringResource(Res.string.calendar_outside_refused_too_many_title),
        text = stringResource(Res.string.calendar_outside_refused_too_many),
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    ) { Icon(Res.drawable.ic_circle_alert, contentDescription = null, tint = NhaTheme.colors.destructiveText) }

@Composable
private fun NameField(
    form: OutsideCalendarForm,
    focusOnOpen: Boolean,
) {
    PanelNameField(
        state = form.name,
        placeholder = stringResource(Res.string.calendar_outside_form_name),
        maxLength = OUTSIDE_CALENDAR_NAME_MAX_LENGTH,
        focusOnOpen = focusOnOpen,
        modifier = Modifier.testTag("outside-form-name"),
    )
    if (form.problem == OutsideCalendarFormProblem.NameMissing) PanelError(stringResource(Res.string.calendar_outside_form_name_missing))
}

@Composable
private fun LinkField(
    form: OutsideCalendarForm,
    focusOnOpen: Boolean = false,
    onDone: (() -> Unit)?,
) {
    val label = stringResource(Res.string.calendar_outside_form_link)
    PanelLabel(label)
    LineField(
        state = form.link,
        label = label,
        kind = LineFieldKind.SecretAddress,
        placeholder = stringResource(Res.string.calendar_outside_form_link_placeholder),
        icon = Res.drawable.ic_link,
        error =
            when (form.problem) {
                OutsideCalendarFormProblem.LinkMissing -> stringResource(Res.string.calendar_outside_form_link_missing)
                OutsideCalendarFormProblem.LinkNotAllowed -> stringResource(Res.string.calendar_outside_refused_link)
                OutsideCalendarFormProblem.NameMissing, OutsideCalendarFormProblem.TooManyCalendars, null -> null
            },
        focusOnOpen = focusOnOpen,
        onDone = onDone,
        modifier = Modifier.testTag("outside-form-link"),
    )
}

@Composable
private fun Colours(form: OutsideCalendarForm) {
    PanelLabel(stringResource(Res.string.calendar_outside_form_colour))
    ColourTiles(
        memberColours.map { name ->
            ColourTile(stringResource(colourName(name)), memberColor(name).color, selected = name == form.colour) { form.colour = name }
        },
    )
}

@Composable
private fun WhoSees(form: OutsideCalendarForm) {
    val family = stringResource(Res.string.calendar_outside_form_family)
    val onlyMe = stringResource(Res.string.calendar_outside_form_only_me)
    PanelLabel(stringResource(Res.string.calendar_outside_form_who_sees))
    SegmentedControl(
        options = listOf(false, true),
        selected = form.private,
        onSelectedChange = { form.private = it },
        optionLabel = { private -> if (private) onlyMe else family },
    )
    PanelHint(
        stringResource(if (form.private) Res.string.calendar_outside_form_only_me_hint else Res.string.calendar_outside_form_family_hint),
    )
}
