package com.nothomealone.ui.catalogue

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.navigationevent.NavigationEventDispatcher
import androidx.navigationevent.NavigationEventDispatcherOwner
import androidx.navigationevent.compose.LocalNavigationEventDispatcherOwner
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_composer_label
import com.nothomealone.resources.common_markdown_editor_bold
import com.nothomealone.resources.common_markdown_editor_bulleted_list
import com.nothomealone.resources.common_markdown_editor_heading
import com.nothomealone.resources.common_markdown_editor_link
import com.nothomealone.resources.common_markdown_editor_quote
import com.nothomealone.resources.common_markdown_editor_toolbar
import com.nothomealone.resources.common_theme_label
import com.nothomealone.resources.ic_arrow_up
import com.nothomealone.resources.ic_bold
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_heading_2
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_layout_grid
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_list
import com.nothomealone.resources.ic_locate_fixed
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_send
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.ic_sun_moon
import com.nothomealone.resources.ic_text_quote
import com.nothomealone.resources.ic_undo_2
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.mobile_catalogue_avatar_jan
import com.nothomealone.resources.mobile_catalogue_bottom_bar_calendar
import com.nothomealone.resources.mobile_catalogue_bottom_bar_chat
import com.nothomealone.resources.mobile_catalogue_bottom_bar_more
import com.nothomealone.resources.mobile_catalogue_bottom_bar_new_messages
import com.nothomealone.resources.mobile_catalogue_bottom_bar_shopping
import com.nothomealone.resources.mobile_catalogue_bottom_bar_today
import com.nothomealone.resources.mobile_catalogue_button_not_now
import com.nothomealone.resources.mobile_catalogue_new_design_add_item
import com.nothomealone.resources.mobile_catalogue_new_design_add_item_form
import com.nothomealone.resources.mobile_catalogue_new_design_bought
import com.nothomealone.resources.mobile_catalogue_new_design_check_in
import com.nothomealone.resources.mobile_catalogue_new_design_dairy
import com.nothomealone.resources.mobile_catalogue_new_design_delete_list
import com.nothomealone.resources.mobile_catalogue_new_design_delete_text
import com.nothomealone.resources.mobile_catalogue_new_design_delete_title
import com.nothomealone.resources.mobile_catalogue_new_design_eggs
import com.nothomealone.resources.mobile_catalogue_new_design_empty_text
import com.nothomealone.resources.mobile_catalogue_new_design_empty_title
import com.nothomealone.resources.mobile_catalogue_new_design_error_text
import com.nothomealone.resources.mobile_catalogue_new_design_error_title
import com.nothomealone.resources.mobile_catalogue_new_design_event_name
import com.nothomealone.resources.mobile_catalogue_new_design_event_title
import com.nothomealone.resources.mobile_catalogue_new_design_find_me
import com.nothomealone.resources.mobile_catalogue_new_design_link_address
import com.nothomealone.resources.mobile_catalogue_new_design_link_once
import com.nothomealone.resources.mobile_catalogue_new_design_link_saved
import com.nothomealone.resources.mobile_catalogue_new_design_link_title
import com.nothomealone.resources.mobile_catalogue_new_design_list
import com.nothomealone.resources.mobile_catalogue_new_design_list_status
import com.nothomealone.resources.mobile_catalogue_new_design_loading_status
import com.nothomealone.resources.mobile_catalogue_new_design_message
import com.nothomealone.resources.mobile_catalogue_new_design_message_time
import com.nothomealone.resources.mobile_catalogue_new_design_milk
import com.nothomealone.resources.mobile_catalogue_new_design_milk_deleted
import com.nothomealone.resources.mobile_catalogue_new_design_milk_note
import com.nothomealone.resources.mobile_catalogue_new_design_new_messages
import com.nothomealone.resources.mobile_catalogue_new_design_offline_field
import com.nothomealone.resources.mobile_catalogue_new_design_ola
import com.nothomealone.resources.mobile_catalogue_new_design_save_event
import com.nothomealone.resources.mobile_catalogue_new_design_send_item
import com.nothomealone.resources.mobile_catalogue_new_design_send_to_chat
import com.nothomealone.resources.mobile_catalogue_new_design_start_shopping
import com.nothomealone.resources.mobile_catalogue_new_design_starts
import com.nothomealone.resources.mobile_catalogue_new_design_time
import com.nothomealone.resources.mobile_catalogue_new_design_tomatoes
import com.nothomealone.resources.mobile_catalogue_new_design_typed
import com.nothomealone.resources.mobile_catalogue_new_design_unread_only
import com.nothomealone.resources.mobile_catalogue_snackbar_undo
import com.nothomealone.resources.mobile_components_dock_clear
import com.nothomealone.resources.mobile_sign_in_server_checking_field
import com.nothomealone.resources.notes_editor_undo
import com.nothomealone.resources.notes_new_note_note_title
import com.nothomealone.resources.notes_note_saved
import com.nothomealone.resources.rewards_mobile_find
import com.nothomealone.resources.rewards_mobile_history
import com.nothomealone.ui.components.ActiveFilterChip
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockMessageRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.DockTab
import com.nothomealone.ui.components.DockTool
import com.nothomealone.ui.components.DockToolRow
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.DockWorkingRow
import com.nothomealone.ui.components.DockWritingRow
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.FoundSetting
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PanelView
import com.nothomealone.ui.components.PictureLayout
import com.nothomealone.ui.components.RestingPanel
import com.nothomealone.ui.components.RestingPanelLine
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.RowSwipe
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.ScreenTitleField
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingsDock
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.dateTimePanel
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.mentions.MentionInput
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.isActive
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalTime
import kotlinx.datetime.plus
import org.jetbrains.compose.resources.stringResource

/** A phone's screen in the catalogue, short enough to see several on one page. */
private val ScreenHeight = 560.dp

/** The most a dock with a panel may take in the catalogue. */
private val DockMaxHeight = 900.dp

@Composable
internal fun ScreenLayoutSamples() {
    MainScreenSample()
    ListScreenSample()
    WritingScreenSample()
    PictureScreenSample()
}

/** Writing what the screen shows, such as a note: its title is a field, and the format tools are in the dock. */
@Composable
private fun WritingScreenSample() {
    val title = stringResource(Res.string.notes_new_note_note_title)
    ScreenLayout(
        title = title,
        titleField = { ScreenTitleField(state = rememberTextFieldState(), placeholder = title) },
        status = ScreenStatus(stringResource(Res.string.notes_note_saved)),
        onBack = {},
        dock = { state -> Dock(state = state) { ToolRow() } },
        modifier = Modifier.height(ScreenHeight),
    ) {}
}

/** A picture that fills the screen, black in light and dark; a tap on it hides the header and the dock. */
@Composable
private fun PictureScreenSample() {
    var partsShown by remember { mutableStateOf(true) }
    PictureLayout(
        title = stringResource(Res.string.mobile_catalogue_new_design_ola),
        status = ScreenStatus(stringResource(Res.string.mobile_catalogue_new_design_time)),
        onBack = {},
        partsShown = partsShown,
        dock = { state ->
            Dock(state = state) {
                DockButtonRow(
                    text = stringResource(Res.string.mobile_catalogue_new_design_send_to_chat),
                    icon = Res.drawable.ic_send,
                    onClick = {},
                    onOptions = {},
                )
            }
        },
        modifier = Modifier.height(ScreenHeight),
    ) {
        Box(
            modifier = Modifier.fillMaxSize().pointerInput(Unit) { detectTapGestures { partsShown = !partsShown } },
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                icon = Res.drawable.ic_image,
                contentDescription = null,
                size = NhaSpacing.space18,
                tint = NhaTheme.colors.mutedForeground,
            )
        }
    }
}

/** A main screen: tabs in the dock, one active filter under the header, something new in the status line. */
@Composable
private fun MainScreenSample() {
    val colors = NhaTheme.colors
    var unreadOnly by remember { mutableStateOf(true) }
    ScreenLayout(
        title = stringResource(Res.string.mobile_catalogue_bottom_bar_chat),
        status = ScreenStatus(stringResource(Res.string.mobile_catalogue_new_design_new_messages), StatusDot.New),
        filters =
            if (unreadOnly) {
                {
                    ChipRow {
                        ActiveFilterChip(
                            text = stringResource(Res.string.mobile_catalogue_new_design_unread_only),
                            onRemove = { unreadOnly = false },
                        )
                    }
                }
            } else {
                null
            },
        dock = { state ->
            Dock(state = state, tabs = sampleTabs()) {
                DockFieldRow(
                    state = rememberTextFieldState(),
                    placeholder = stringResource(Res.string.chat_composer_label),
                    sendLabel = stringResource(Res.string.mobile_catalogue_new_design_send_to_chat),
                    onSend = {},
                    onOptions = {},
                )
            }
        },
        modifier = Modifier.height(ScreenHeight),
    ) { padding ->
        Column(modifier = Modifier.verticalScroll(rememberScrollState()).padding(padding)) {
            val ola = stringResource(Res.string.mobile_catalogue_new_design_ola)
            ScreenRow(
                title = ola,
                supporting = stringResource(Res.string.mobile_catalogue_new_design_message),
                value = stringResource(Res.string.mobile_catalogue_new_design_message_time),
                emphasis = RowEmphasis.New,
                lead = { Avatar(name = ola, color = colors.members.violet) },
                trailing = { Count(count = 128) },
                onClick = {},
            )
            val jan = stringResource(Res.string.mobile_catalogue_avatar_jan)
            ScreenRow(
                title = jan,
                supporting = stringResource(Res.string.mobile_catalogue_new_design_milk_note),
                value = stringResource(Res.string.mobile_catalogue_new_design_time),
                lead = { Avatar(name = jan, color = colors.members.green) },
                onClick = {},
            )
        }
    }
}

/** A pushed screen that works: add an item, tick one off, fold the bought ones, open the options and delete. */
@Composable
private fun ListScreenSample() {
    var panel by remember { mutableStateOf<SamplePanel?>(null) }
    val list = stringResource(Res.string.mobile_catalogue_new_design_list)
    val milk = stringResource(Res.string.mobile_catalogue_new_design_milk)
    val tomatoes = stringResource(Res.string.mobile_catalogue_new_design_tomatoes)
    val eggs = stringResource(Res.string.mobile_catalogue_new_design_eggs)
    var toBuy by remember { mutableStateOf(listOf(milk, tomatoes)) }
    var bought by remember { mutableStateOf(listOf(eggs)) }
    var showBought by remember { mutableStateOf(true) }
    ScreenLayout(
        title = list,
        status = ScreenStatus(stringResource(Res.string.mobile_catalogue_new_design_list_status)),
        onBack = {},
        dock = { state ->
            Dock(
                state = state,
                panel =
                    when (panel) {
                        SamplePanel.Options -> listOptionsPanel(onDelete = { panel = SamplePanel.Delete }, onClose = { panel = null })
                        SamplePanel.Delete -> deleteListPanel(onClose = { panel = SamplePanel.Options })
                        null -> null
                    },
                nextStep = startShopping(),
            ) {
                AddItemRow(
                    state = rememberTextFieldState(),
                    onSend = { toBuy = listOf(it) + (toBuy - it) },
                    onOptions = { panel = SamplePanel.Options },
                )
            }
        },
        modifier = Modifier.height(ScreenHeight),
    ) { padding ->
        Column(modifier = Modifier.verticalScroll(rememberScrollState()).padding(padding)) {
            SectionTitle(title = stringResource(Res.string.mobile_catalogue_new_design_dairy))
            toBuy.forEach { item ->
                ListItemRow(name = item, bought = false) {
                    toBuy = toBuy - item
                    bought = bought + item
                }
            }
            SectionTitle(
                title = stringResource(Res.string.mobile_catalogue_new_design_bought),
                count = bought.size,
                expanded = showBought,
                onExpandedChange = { showBought = it },
            )
            if (showBought) {
                bought.forEach { item ->
                    ListItemRow(name = item, bought = true) {
                        bought = bought - item
                        toBuy = toBuy + item
                    }
                }
            }
        }
    }
}

private enum class SamplePanel { Options, Delete }

@Composable
private fun ListItemRow(
    name: String,
    bought: Boolean,
    onToggle: () -> Unit,
) {
    ScreenRow(
        title = name,
        emphasis = if (bought) RowEmphasis.Done else RowEmphasis.Plain,
        lead = {
            Checkbox(
                checked = bought,
                onCheckedChange = { onToggle() },
                label = name,
                shape = CheckboxShape.Round,
                showLabel = false,
            )
        },
        swipe =
            RowSwipe(
                label = stringResource(Res.string.mobile_catalogue_new_design_bought),
                icon = Res.drawable.ic_check,
                onSwipe = onToggle,
            ).takeUnless { bought },
        onClick = {},
    )
}

/** The dock's row in every situation of the guidelines, section 2. */
@Composable
internal fun DockSamples() {
    val checkIn = stringResource(Res.string.mobile_catalogue_new_design_check_in)
    DockSample { AddItemRow(state = rememberTextFieldState(), onSend = {}, onOptions = {}) }
    DockSample {
        AddItemRow(
            state = rememberTextFieldState(stringResource(Res.string.mobile_catalogue_new_design_typed)),
            onSend = {},
            onOptions = {},
        )
    }
    DockSample { AddItemRow(state = rememberTextFieldState(), onSend = {}, onOptions = {}, enabled = false) }
    // A list to look at only.
    DockSample {
        DockFieldRow(
            state = rememberTextFieldState(),
            placeholder = stringResource(Res.string.rewards_mobile_find),
            secondary = DockAction(stringResource(Res.string.rewards_mobile_history), Res.drawable.ic_history) {},
        )
    }
    DockSample { WritingRow() }
    DockSample {
        DockMessageRow(
            state = rememberTextFieldState(),
            placeholder = stringResource(Res.string.chat_composer_label),
            onClose = {},
            sendLabel = stringResource(Res.string.mobile_catalogue_new_design_send_to_chat),
            onSend = {},
        )
    }
    DockSample(tabs = sampleTabs()) {
        DockButtonRow(
            text = checkIn,
            icon = Res.drawable.ic_map_pin,
            onClick = {},
            onOptions = {},
            secondary =
                DockAction(
                    label = stringResource(Res.string.mobile_catalogue_new_design_find_me),
                    icon = Res.drawable.ic_locate_fixed,
                    count = 2,
                    onClick = {},
                ),
        )
    }
    DockSample { DockButtonRow(text = checkIn, onClick = {}, onOptions = {}, busy = true) }
    DockSample { DockButtonRow(text = checkIn, onClick = {}, enabled = false) }
    val notNow = DockChoice(stringResource(Res.string.mobile_catalogue_button_not_now), onClick = {})
    DockSample { DockButtonRow(text = checkIn, onClick = {}, choices = listOf(notNow)) }
    DockSample { DockWorkingRow(text = stringResource(Res.string.mobile_sign_in_server_checking_field), onStop = {}) }
    DockSample { ToolRow() }
    SettingsDockSample()
    // Under a main screen that hasn't moved to the new design.
    DockSample(tabs = sampleTabs(), row = null)
}

/** Writing a longer text: the format tools in the field's place. */
@Composable
private fun ToolRow() {
    var bold by remember { mutableStateOf(true) }
    DockToolRow(
        tools =
            listOf(
                DockTool(stringResource(Res.string.common_markdown_editor_bold), Res.drawable.ic_bold, selected = bold) { bold = !bold },
                DockTool(stringResource(Res.string.common_markdown_editor_heading), Res.drawable.ic_heading_2, selected = false) {},
                DockTool(stringResource(Res.string.common_markdown_editor_bulleted_list), Res.drawable.ic_list, selected = false) {},
                DockTool(stringResource(Res.string.common_markdown_editor_link), Res.drawable.ic_link, selected = false) {},
                DockTool(stringResource(Res.string.common_markdown_editor_quote), Res.drawable.ic_text_quote, selected = false) {},
                DockTool(stringResource(Res.string.notes_editor_undo), Res.drawable.ic_undo_2, enabled = false) {},
            ),
        toolsLabel = stringResource(Res.string.common_markdown_editor_toolbar),
        main = DockAction(stringResource(Res.string.mobile_catalogue_new_design_send_item), Res.drawable.ic_check) {},
        onOptions = {},
    )
}

/** Writing in a field that names members, as a message does. */
@Composable
private fun WritingRow() {
    val typed = stringResource(Res.string.mobile_catalogue_new_design_typed)
    var value by remember { mutableStateOf(MentionValue(typed)) }
    DockWritingRow(
        main =
            DockAction(
                label = stringResource(Res.string.mobile_catalogue_new_design_send_item),
                icon = Res.drawable.ic_arrow_up,
                onClick = {},
            ),
        onStop =
            DockAction(
                label = stringResource(Res.string.mobile_components_dock_clear),
                icon = Res.drawable.ic_x,
                onClick = { value = MentionValue() },
            ),
        mainEnabled = !value.isBlank,
    ) { modifier ->
        MentionInput(value = value, onValueChange = { value = it }, candidates = emptyList(), modifier = modifier)
    }
}

/** The dock of a screen of settings, whose field finds one of them. */
@Composable
private fun SettingsDockSample() {
    val theme = FoundSetting(stringResource(Res.string.common_theme_label), Res.drawable.ic_sun_moon, onOpen = {})
    DockFrame { state ->
        SettingsDock(state = state, snackbar = rememberSnackbarHostState(), settings = listOf(theme), panel = null, onOptions = {})
    }
}

/** What opens from the dock: options, a form, its date, the question before deleting and what shows only once. */
@Composable
internal fun DockPanelSamples() {
    DockSample(panel = listOptionsPanel(onDelete = {}, onClose = {})) {
        AddItemRow(state = rememberTextFieldState(), onSend = {}, onOptions = {})
    }
    DockSample(panel = eventFormPanel()) {}
    DockSample(panel = eventDatePanel()) {}
    DockSample(panel = deleteListPanel(onClose = {})) {}
    DockSample(panel = privateLinkPanel()) {}
    RestingPanelSample(PanelView.Folded)
    RestingPanelSample(PanelView.Open)
}

/** What rests over a map, which stays in use above it: its line, folded, and the details, open. */
@Composable
private fun RestingPanelSample(initialView: PanelView) {
    var view by remember { mutableStateOf(initialView) }
    val ola = stringResource(Res.string.mobile_catalogue_new_design_ola)
    val time = stringResource(Res.string.mobile_catalogue_new_design_time)
    val checkIn = stringResource(Res.string.mobile_catalogue_new_design_check_in)
    val violet = NhaTheme.colors.members.violet
    ScreenLayout(
        title = ola,
        status = ScreenStatus(time, StatusDot.Live),
        fullScreen = true,
        dock = { state ->
            Dock(
                state = state,
                resting =
                    RestingPanel(
                        title = ola,
                        supporting = time,
                        view = view,
                        onViewChange = { view = it },
                        folded = {
                            RestingPanelLine(
                                title = ola,
                                supporting = time,
                                onClick = { view = PanelView.Open },
                                lead = { Avatar(name = ola, color = violet) },
                            )
                        },
                        open = { ListOptions(onDelete = {}) },
                    ),
            ) { DockButtonRow(text = checkIn, icon = Res.drawable.ic_map_pin, onClick = {}, onOptions = {}) }
        },
        modifier = Modifier.height(ScreenHeight),
    ) { Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.muted)) }
}

@Composable
internal fun NextStepSamples() {
    DockSample(nextStep = startShopping()) { AddItemRow(state = rememberTextFieldState(), onSend = {}, onOptions = {}) }
    val snackbar = rememberSnackbarHostState()
    val message = stringResource(Res.string.mobile_catalogue_new_design_milk_deleted)
    val undo = stringResource(Res.string.mobile_catalogue_snackbar_undo)
    LaunchedEffect(snackbar, message, undo) {
        // Again each time it goes, so it can be looked at for as long as it takes.
        while (isActive) snackbar.show(message, undo)
    }
    DockSample(
        nextStep = startShopping(),
        snackbar = snackbar,
    ) { AddItemRow(state = rememberTextFieldState(), onSend = {}, onOptions = {}) }
}

/** The four states of the guidelines, section 7. */
@Composable
internal fun ScreenStatesSamples() {
    val list = stringResource(Res.string.mobile_catalogue_bottom_bar_shopping)
    val time = stringResource(Res.string.mobile_catalogue_new_design_time)
    StateSample(list, ScreenStatus(stringResource(Res.string.mobile_catalogue_new_design_loading_status))) { LoadingRows() }
    StateSample(list, status = null) {
        EmptyMessage(
            icon = Res.drawable.ic_shopping_basket,
            title = stringResource(Res.string.mobile_catalogue_new_design_empty_title),
            text = stringResource(Res.string.mobile_catalogue_new_design_empty_text),
        )
    }
    StateSample(list, offlineStatus(asOf = time), online = false) {
        ScreenRow(
            title = stringResource(Res.string.mobile_catalogue_new_design_list),
            supporting = stringResource(Res.string.mobile_catalogue_new_design_list_status),
            lead = { LeadTile(Res.drawable.ic_shopping_basket) },
            onClick = {},
        )
    }
    ScreenLayout(
        title = stringResource(Res.string.mobile_catalogue_bottom_bar_chat),
        status = couldNotLoadStatus(),
        dock = { state -> Dock(state = state) { DockTryAgainRow(onClick = {}) } },
        modifier = Modifier.height(ScreenHeight),
    ) { padding ->
        Column(modifier = Modifier.verticalScroll(rememberScrollState()).padding(padding)) {
            EmptyMessage(
                icon = Res.drawable.ic_cloud_off,
                title = stringResource(Res.string.mobile_catalogue_new_design_error_title),
                text = stringResource(Res.string.mobile_catalogue_new_design_error_text),
            )
        }
    }
}

@Composable
private fun StateSample(
    title: String,
    status: ScreenStatus?,
    online: Boolean = true,
    content: @Composable () -> Unit,
) {
    ScreenLayout(
        title = title,
        status = status,
        dock = { state ->
            Dock(state = state) { AddItemRow(state = rememberTextFieldState(), onSend = {}, onOptions = {}, enabled = online) }
        },
        modifier = Modifier.height(ScreenHeight),
    ) { padding ->
        Column(modifier = Modifier.verticalScroll(rememberScrollState()).padding(padding)) { content() }
    }
}

/**
 * A [Dock] on a strip of page. Its open panel must not take the Back that leaves the catalogue, so it gets
 * a Back of its own that nothing calls.
 */
@Composable
private fun DockSample(
    panel: DockPanel? = null,
    tabs: List<DockTab> = emptyList(),
    nextStep: DockNextStep? = null,
    snackbar: SnackbarHostState? = null,
    row: (@Composable () -> Unit)?,
) = DockFrame { state -> Dock(state = state, panel = panel, tabs = tabs, nextStep = nextStep, snackbar = snackbar, row = row) }

/** The foot of a page for a [dock], whose panels don't take the catalogue's own Back. */
@Composable
private fun DockFrame(dock: @Composable (DockState) -> Unit) {
    val unusedBack =
        remember {
            object : NavigationEventDispatcherOwner {
                override val navigationEventDispatcher = NavigationEventDispatcher()
            }
        }
    CompositionLocalProvider(LocalNavigationEventDispatcherOwner provides unusedBack) {
        Box(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(max = DockMaxHeight)
                    .background(NhaTheme.colors.page)
                    .padding(top = NhaSpacing.space3),
        ) {
            dock(remember { DockState() })
        }
    }
}

@Composable
private fun AddItemRow(
    state: TextFieldState,
    onSend: (String) -> Unit,
    onOptions: () -> Unit,
    enabled: Boolean = true,
) {
    DockFieldRow(
        state = state,
        placeholder =
            stringResource(
                if (enabled) Res.string.mobile_catalogue_new_design_add_item else Res.string.mobile_catalogue_new_design_offline_field,
            ),
        sendLabel = stringResource(Res.string.mobile_catalogue_new_design_send_item),
        onSend = onSend,
        onOptions = onOptions,
        fullForm = DockAction(label = stringResource(Res.string.mobile_catalogue_new_design_add_item_form), onClick = {}),
        enabled = enabled,
    )
}

@Composable
private fun listOptionsPanel(
    onDelete: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.mobile_catalogue_new_design_list)
    return DockPanel(key = SamplePanel.Options, title = title, onClose = onClose) {
        PanelTitle(title = title, supporting = stringResource(Res.string.mobile_catalogue_new_design_list_status))
        ListOptions(onDelete = onDelete)
    }
}

@Composable
private fun deleteListPanel(onClose: () -> Unit): DockPanel =
    questionPanel(
        key = SamplePanel.Delete,
        title = stringResource(Res.string.mobile_catalogue_new_design_delete_title),
        text = stringResource(Res.string.mobile_catalogue_new_design_delete_text),
        act = stringResource(Res.string.mobile_catalogue_new_design_delete_list),
        onAct = onClose,
        onClose = onClose,
    )

@Composable
private fun eventFormPanel(): DockPanel {
    val name = stringResource(Res.string.mobile_catalogue_new_design_event_name)
    val nameState = rememberTextFieldState(stringResource(Res.string.mobile_catalogue_new_design_event_title))
    return DockPanel(
        key = "event",
        title = name,
        onClose = {},
        row = { DockButtonRow(text = stringResource(Res.string.mobile_catalogue_new_design_save_event), onClick = {}) },
    ) {
        PanelNameField(state = nameState, placeholder = name)
        EventForm()
    }
}

@Composable
private fun eventDatePanel(): DockPanel =
    dateTimePanel(
        key = "event-date",
        title = stringResource(Res.string.mobile_catalogue_new_design_starts),
        date = SampleToday.plus(1, DateTimeUnit.DAY),
        time = LocalTime(hour = 16, minute = 0),
        today = SampleToday,
        onSet = { _, _ -> },
        onClose = {},
        minDate = SampleToday,
        timeFrom = LocalTime(hour = 16, minute = 0),
    )

/** Only its wide button closes it. */
@Composable
private fun privateLinkPanel(): DockPanel {
    val title = stringResource(Res.string.mobile_catalogue_new_design_link_title)
    return DockPanel(
        key = "private-link",
        title = title,
        onClose = {},
        locked = true,
        row = { DockButtonRow(text = stringResource(Res.string.mobile_catalogue_new_design_link_saved), onClick = {}) },
    ) {
        PanelTitle(title = title, supporting = stringResource(Res.string.mobile_catalogue_new_design_link_once))
        PanelText(stringResource(Res.string.mobile_catalogue_new_design_link_address))
    }
}

@Composable
private fun startShopping(): DockNextStep =
    DockNextStep(
        text = stringResource(Res.string.mobile_catalogue_new_design_start_shopping),
        icon = Res.drawable.ic_shopping_cart,
        onClick = {},
    )

@Composable
private fun sampleTabs(): List<DockTab> =
    listOf(
        DockTab(stringResource(Res.string.mobile_catalogue_bottom_bar_today), Res.drawable.ic_house, selected = false, onClick = {}),
        DockTab(
            label = stringResource(Res.string.mobile_catalogue_bottom_bar_shopping),
            icon = Res.drawable.ic_shopping_cart,
            selected = false,
            count = 3,
            onClick = {},
        ),
        DockTab(stringResource(Res.string.mobile_catalogue_bottom_bar_calendar), Res.drawable.ic_calendar, selected = false, onClick = {}),
        DockTab(
            label = stringResource(Res.string.mobile_catalogue_bottom_bar_chat),
            icon = Res.drawable.ic_message_circle,
            selected = true,
            count = 128,
            onClick = {},
        ),
        DockTab(
            label = stringResource(Res.string.mobile_catalogue_bottom_bar_more),
            icon = Res.drawable.ic_layout_grid,
            selected = false,
            news = stringResource(Res.string.mobile_catalogue_bottom_bar_new_messages),
            onClick = {},
        ),
    )

@Preview
@Composable
private fun NewDesignScreensPreview() {
    ComponentPreview {
        ScreenLayoutSamples()
        DockPanelSamples()
    }
}
