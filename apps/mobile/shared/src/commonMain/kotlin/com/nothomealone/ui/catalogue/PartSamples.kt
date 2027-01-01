package com.nothomealone.ui.catalogue

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.tooling.preview.Preview
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_mobile_disabled
import com.nothomealone.resources.common_colours_red
import com.nothomealone.resources.common_colours_teal
import com.nothomealone.resources.common_just_say_it_blocked_list
import com.nothomealone.resources.common_just_say_it_kinds_shopping_item
import com.nothomealone.resources.common_just_say_it_who_is_it_for
import com.nothomealone.resources.documents_files_failed
import com.nothomealone.resources.documents_form_title_placeholder
import com.nothomealone.resources.documents_mobile_files_deleted_on_save
import com.nothomealone.resources.ic_battery_low
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_circle_dashed
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_file_image
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_file_video_camera
import com.nothomealone.resources.ic_folder
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_inbox
import com.nothomealone.resources.ic_list_ordered
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_send
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.ic_sun
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_phone_places_around_it
import com.nothomealone.resources.location_phone_setup_background_disclosure
import com.nothomealone.resources.location_phone_setup_background_without_body
import com.nothomealone.resources.location_phone_setup_background_without_title
import com.nothomealone.resources.location_phone_setup_battery_lead
import com.nothomealone.resources.location_places_alerts_arrives
import com.nothomealone.resources.location_places_alerts_leaves
import com.nothomealone.resources.location_places_icons_home
import com.nothomealone.resources.location_places_metres
import com.nothomealone.resources.location_states_battery
import com.nothomealone.resources.location_states_battery_percent
import com.nothomealone.resources.location_today_family
import com.nothomealone.resources.location_today_open_map
import com.nothomealone.resources.location_your_location_nobody_sees
import com.nothomealone.resources.mobile_catalogue_avatar_anna
import com.nothomealone.resources.mobile_catalogue_avatar_jan
import com.nothomealone.resources.mobile_catalogue_avatar_tomek
import com.nothomealone.resources.mobile_catalogue_design_add_item
import com.nothomealone.resources.mobile_catalogue_design_add_more
import com.nothomealone.resources.mobile_catalogue_design_all_day
import com.nothomealone.resources.mobile_catalogue_design_bought
import com.nothomealone.resources.mobile_catalogue_design_clear
import com.nothomealone.resources.mobile_catalogue_design_dairy
import com.nothomealone.resources.mobile_catalogue_design_day
import com.nothomealone.resources.mobile_catalogue_design_delete_list
import com.nothomealone.resources.mobile_catalogue_design_description
import com.nothomealone.resources.mobile_catalogue_design_everyone
import com.nothomealone.resources.mobile_catalogue_design_face_on_the_way
import com.nothomealone.resources.mobile_catalogue_design_face_work
import com.nothomealone.resources.mobile_catalogue_design_family
import com.nothomealone.resources.mobile_catalogue_design_from
import com.nothomealone.resources.mobile_catalogue_design_hint
import com.nothomealone.resources.mobile_catalogue_design_history
import com.nothomealone.resources.mobile_catalogue_design_list
import com.nothomealone.resources.mobile_catalogue_design_list_status
import com.nothomealone.resources.mobile_catalogue_design_message
import com.nothomealone.resources.mobile_catalogue_design_message_time
import com.nothomealone.resources.mobile_catalogue_design_milk
import com.nothomealone.resources.mobile_catalogue_design_milk_amount
import com.nothomealone.resources.mobile_catalogue_design_milk_note
import com.nothomealone.resources.mobile_catalogue_design_next_event_details
import com.nothomealone.resources.mobile_catalogue_design_next_event_in
import com.nothomealone.resources.mobile_catalogue_design_ola
import com.nothomealone.resources.mobile_catalogue_design_order
import com.nothomealone.resources.mobile_catalogue_design_order_value
import com.nothomealone.resources.mobile_catalogue_design_pin
import com.nothomealone.resources.mobile_catalogue_design_place
import com.nothomealone.resources.mobile_catalogue_design_produce
import com.nothomealone.resources.mobile_catalogue_design_quantity
import com.nothomealone.resources.mobile_catalogue_design_rename
import com.nothomealone.resources.mobile_catalogue_design_repeat
import com.nothomealone.resources.mobile_catalogue_design_screen_text
import com.nothomealone.resources.mobile_catalogue_design_send_to_chat
import com.nothomealone.resources.mobile_catalogue_design_shop
import com.nothomealone.resources.mobile_catalogue_design_starts
import com.nothomealone.resources.mobile_catalogue_design_swimming
import com.nothomealone.resources.mobile_catalogue_design_swimming_place
import com.nothomealone.resources.mobile_catalogue_design_time
import com.nothomealone.resources.mobile_catalogue_design_to
import com.nothomealone.resources.mobile_catalogue_design_tomatoes
import com.nothomealone.resources.mobile_catalogue_design_tomatoes_amount
import com.nothomealone.resources.mobile_catalogue_design_unread_only
import com.nothomealone.resources.mobile_catalogue_design_who
import com.nothomealone.resources.mobile_components_input_invalid
import com.nothomealone.resources.mobile_just_say_it_change_said
import com.nothomealone.resources.notes_colour_none
import com.nothomealone.resources.rewards_emoji_names_ice_cream
import com.nothomealone.resources.rewards_rewards_cost
import com.nothomealone.resources.rewards_rewards_missing
import com.nothomealone.text.wordStartRanges
import com.nothomealone.ui.components.ActiveFilterChip
import com.nothomealone.ui.components.AddLineRow
import com.nothomealone.ui.components.AddMoreChip
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.BigNumber
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.ChoiceRow
import com.nothomealone.ui.components.ColourTile
import com.nothomealone.ui.components.ColourTiles
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.DayStrip
import com.nothomealone.ui.components.DesignSurface
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DragHandle
import com.nothomealone.ui.components.Face
import com.nothomealone.ui.components.FaceRow
import com.nothomealone.ui.components.Fact
import com.nothomealone.ui.components.FactRow
import com.nothomealone.ui.components.GridPicture
import com.nothomealone.ui.components.LargePictures
import com.nothomealone.ui.components.LeadEmoji
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LeadTime
import com.nothomealone.ui.components.LocalDesignSurface
import com.nothomealone.ui.components.Meter
import com.nothomealone.ui.components.NextEventCard
import com.nothomealone.ui.components.NoteRow
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.PersonChip
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.PictureGridRow
import com.nothomealone.ui.components.PictureStrip
import com.nothomealone.ui.components.PlaceChip
import com.nothomealone.ui.components.ProgressRing
import com.nothomealone.ui.components.QuantityRow
import com.nothomealone.ui.components.QuoteRow
import com.nothomealone.ui.components.ReorderableRows
import com.nothomealone.ui.components.RowBar
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.RowSwipe
import com.nothomealone.ui.components.RowTag
import com.nothomealone.ui.components.SaidRow
import com.nothomealone.ui.components.ScreenHint
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenText
import com.nothomealone.ui.components.SectionMoreRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.StepRow
import com.nothomealone.ui.components.StripDay
import com.nothomealone.ui.components.SuggestionRow
import com.nothomealone.ui.components.TimelineDot
import com.nothomealone.ui.components.TimelineRow
import com.nothomealone.ui.components.ValueRow
import com.nothomealone.ui.components.WeekdayPicker
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.DayOfWeek
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Parts on a [ScreenLayout][com.nothomealone.ui.components.ScreenLayout]'s page. */
@Composable
internal fun PageSample(content: @Composable ColumnScope.() -> Unit) {
    CompositionLocalProvider(LocalDesignSurface provides DesignSurface.Page) {
        Column(modifier = Modifier.fillMaxWidth().background(NhaTheme.colors.page), content = content)
    }
}

/** Parts in the panel that opens from the dock. */
@Composable
internal fun PanelSample(content: @Composable ColumnScope.() -> Unit) {
    CompositionLocalProvider(LocalDesignSurface provides DesignSurface.Dock) {
        Column(
            modifier = Modifier.fillMaxWidth().background(NhaTheme.colors.popover).padding(vertical = NhaSpacing.space2),
            content = content,
        )
    }
}

@Composable
internal fun ScreenRowSamples() {
    val colors = NhaTheme.colors
    val ola = stringResource(Res.string.mobile_catalogue_design_ola)
    val milk = stringResource(Res.string.mobile_catalogue_design_milk)
    var bought by remember { mutableStateOf(false) }
    PageSample {
        ScreenRow(
            title = stringResource(Res.string.mobile_catalogue_design_list),
            supporting = stringResource(Res.string.mobile_catalogue_design_list_status),
            lead = { LeadTile(Res.drawable.ic_shopping_basket) },
            onClick = {},
        )
        ScreenRow(
            title = stringResource(Res.string.mobile_catalogue_design_list),
            supporting = stringResource(Res.string.mobile_catalogue_design_list_status),
            lead = { ProgressRing(left = 5, done = 7) },
            onClick = {},
        )
        ScreenRow(
            title = milk,
            supporting = stringResource(Res.string.mobile_catalogue_design_milk_note),
            value = stringResource(Res.string.mobile_catalogue_design_milk_amount),
            emphasis = if (bought) RowEmphasis.Done else RowEmphasis.Plain,
            lead = {
                Checkbox(
                    checked = bought,
                    onCheckedChange = { bought = it },
                    label = milk,
                    shape = CheckboxShape.Round,
                    showLabel = false,
                )
            },
            swipe =
                RowSwipe(stringResource(Res.string.mobile_catalogue_design_bought), Res.drawable.ic_check) { bought = !bought },
            onOptions = {},
            onClick = {},
        )
        ScreenRow(
            title = stringResource(Res.string.rewards_emoji_names_ice_cream),
            supporting = pluralStringResource(Res.plurals.rewards_rewards_missing, 5, "5"),
            value = pluralStringResource(Res.plurals.rewards_rewards_cost, 50, "50"),
            lead = { LeadEmoji("🍦") },
            progress = 0.9f,
            onClick = {},
        )
        val tomatoes = stringResource(Res.string.mobile_catalogue_design_tomatoes)
        ScreenRow(
            title = tomatoes,
            value = stringResource(Res.string.mobile_catalogue_design_tomatoes_amount),
            emphasis = RowEmphasis.Done,
            lead = {
                Checkbox(checked = true, onCheckedChange = {}, label = tomatoes, shape = CheckboxShape.Round, showLabel = false)
            },
            onClick = {},
        )
        var picked by remember { mutableStateOf(true) }
        ScreenRow(
            title = tomatoes,
            value = stringResource(Res.string.mobile_catalogue_design_tomatoes_amount),
            picked = picked,
            onClick = { picked = !picked },
        )
        ScreenRow(
            title = stringResource(Res.string.mobile_catalogue_design_swimming),
            supporting = stringResource(Res.string.mobile_catalogue_design_swimming_place),
            bar = RowBar(colors.members.teal.color),
            lead = {
                LeadTime(
                    start = stringResource(Res.string.mobile_catalogue_design_from),
                    end = stringResource(Res.string.mobile_catalogue_design_to),
                )
            },
            onClick = {},
        )
        ScreenRow(
            title = ola,
            supporting = stringResource(Res.string.mobile_catalogue_design_message),
            value = stringResource(Res.string.mobile_catalogue_design_message_time),
            emphasis = RowEmphasis.New,
            lead = { Avatar(name = ola, color = colors.members.violet) },
            trailing = { Count(count = 2) },
            onClick = {},
        )
        val message = stringResource(Res.string.mobile_catalogue_design_message)
        var suggestionLeftOut by remember { mutableStateOf(false) }
        ScreenRow(
            title = ola,
            supporting = message,
            value = stringResource(Res.string.mobile_catalogue_design_message_time),
            lead = { Avatar(name = ola, color = colors.members.violet) },
            supportingMarks = wordStartRanges(message, message.substringBefore(' ')),
            onClick = {},
        )
        ScreenRow(
            title = ola,
            supporting = stringResource(Res.string.accounts_members_mobile_disabled),
            emphasis = RowEmphasis.Off,
            lead = { Avatar(name = ola, color = colors.members.violet) },
            onClick = {},
        )
        mapOf(
            RowEmphasis.Wrong to Res.string.documents_files_failed,
            RowEmphasis.Leaving to Res.string.documents_mobile_files_deleted_on_save,
        ).forEach { (emphasis, why) ->
            ScreenRow(
                title = stringResource(Res.string.documents_form_title_placeholder),
                supporting = stringResource(why),
                emphasis = emphasis,
                lead = { LeadTile(Res.drawable.ic_file_text) },
            )
        }
        ScreenRow(
            title = stringResource(Res.string.mobile_catalogue_design_dairy),
            lead = { LeadTile(Res.drawable.ic_shopping_basket) },
            trailing = { DragHandle(onStart = {}, onDrag = {}, onEnd = {}) },
            onClick = {},
        )
        ScreenRow(
            title = stringResource(Res.string.location_places_icons_home),
            lead = { LeadTile(Res.drawable.ic_house) },
            trailing = { RowTag(stringResource(Res.string.location_places_icons_home), Res.drawable.ic_house) },
            onClick = {},
        )
        ScreenRow(
            title = stringResource(Res.string.location_phone_setup_background_without_title),
            supporting = stringResource(Res.string.location_phone_setup_background_without_body),
            lead = { LeadTile(Res.drawable.ic_circle_alert) },
            wrap = true,
        )
        CalloutRow(title = ola, text = message) { Avatar(name = ola, color = colors.members.violet) }
        NoteRow(stringResource(Res.string.location_your_location_nobody_sees), Res.drawable.ic_eye_off)
        QuoteRow(message, changeLabel = stringResource(Res.string.mobile_just_say_it_change_said), onChange = {})
        SuggestionRow(
            kind = stringResource(Res.string.common_just_say_it_kinds_shopping_item),
            title = stringResource(Res.string.mobile_catalogue_design_milk),
            icon = Res.drawable.ic_shopping_basket,
            leftOut = suggestionLeftOut,
            onLeaveOut = { suggestionLeftOut = it },
            onClick = {},
            supporting = stringResource(Res.string.mobile_catalogue_design_list),
            question = stringResource(Res.string.common_just_say_it_who_is_it_for),
            failure = stringResource(Res.string.common_just_say_it_blocked_list),
        )
        ScreenText(stringResource(Res.string.mobile_catalogue_design_screen_text))
        ScreenHint(stringResource(Res.string.mobile_catalogue_design_hint))
    }
}

/** A number a screen is about, and a step's meter over its sentences, the first one prominent. */
@Composable
internal fun MeterSamples() {
    PageSample {
        BigNumber(
            value = stringResource(Res.string.location_states_battery_percent, "64"),
            unit = stringResource(Res.string.location_states_battery),
        )
        Meter(part = 2, all = 5)
        PanelText(stringResource(Res.string.location_phone_setup_background_disclosure), prominent = true)
        PanelText(stringResource(Res.string.location_phone_setup_battery_lead))
    }
}

/** An item's quantity, when something starts, on which weekdays, what is wrong, a note and which list it goes on. */
@Composable
internal fun ItemFormSamples() {
    val quantity = rememberTextFieldState("2")
    val note = rememberTextFieldState()
    var wrong by remember { mutableStateOf(false) }
    var weekdays by remember { mutableStateOf(setOf(DayOfWeek.TUESDAY, DayOfWeek.THURSDAY)) }
    val list = stringResource(Res.string.mobile_catalogue_design_list)
    val milk = stringResource(Res.string.mobile_catalogue_design_milk)
    val dairy = stringResource(Res.string.mobile_catalogue_design_dairy)
    var lines by remember(milk, dairy) { mutableStateOf(listOf(milk, dairy)) }
    val newLine = rememberTextFieldState()
    PanelSample {
        QuantityRow(
            label = stringResource(Res.string.mobile_catalogue_design_quantity),
            icon = Res.drawable.ic_shopping_basket,
            state = quantity,
            onLess = {},
            onMore = {},
        )
        StepRow(
            label = stringResource(Res.string.location_phone_places_around_it),
            icon = Res.drawable.ic_circle_dashed,
            value = stringResource(Res.string.location_places_metres, "150"),
            onLess = null,
            onMore = {},
        )
        ChoiceRow(
            title = stringResource(Res.string.mobile_catalogue_design_ola),
            lead = {
                Avatar(name = stringResource(Res.string.mobile_catalogue_design_ola), color = NhaTheme.colors.members.violet)
            },
        ) {
            ChoiceChip(stringResource(Res.string.location_places_alerts_arrives), selected = true, onSelectedChange = {})
            ChoiceChip(stringResource(Res.string.location_places_alerts_leaves), selected = false, onSelectedChange = {})
        }
        ValueRow(
            label = stringResource(Res.string.mobile_catalogue_design_starts),
            icon = Res.drawable.ic_clock,
            values =
                listOf(
                    stringResource(Res.string.mobile_catalogue_design_day),
                    stringResource(Res.string.mobile_catalogue_design_from),
                ),
            onClick = { wrong = !wrong },
        )
        // It scrolls to itself as it appears, so it waits for a tap on the row.
        if (wrong) PanelError(stringResource(Res.string.mobile_components_input_invalid))
        WeekdayPicker(picked = weekdays, onToggle = { weekdays = if (it in weekdays) weekdays - it else weekdays + it })
        PanelTextField(
            state = note,
            label = stringResource(Res.string.mobile_catalogue_design_description),
            placeholder = stringResource(Res.string.mobile_catalogue_design_description),
        )
        PanelHint(stringResource(Res.string.mobile_catalogue_design_hint))
        ReorderableRows(
            items = lines,
            key = { it },
            onMove = { line, to -> lines = (lines - line).let { it.take(to) + line + it.drop(to) } },
        ) { line, handle ->
            ScreenRow(title = line, trailing = handle, onClick = {})
        }
        AddLineRow(
            state = newLine,
            placeholder = stringResource(Res.string.mobile_catalogue_design_add_item),
            addLabel = stringResource(Res.string.mobile_catalogue_design_add_item),
            onAdd = { line ->
                (line !in lines).also { if (it) lines = lines + line }
            },
        )
        PickRow(text = list, picked = true, onPick = {})
        PickRow(text = stringResource(Res.string.mobile_catalogue_design_family), picked = false, onPick = {})
        val ola = stringResource(Res.string.mobile_catalogue_design_ola)
        PickRow(
            text = ola,
            picked = true,
            onPick = {},
            supporting = stringResource(Res.string.mobile_catalogue_design_family),
            lead = { Avatar(name = ola, color = NhaTheme.colors.members.violet) },
        )
    }
}

@Composable
internal fun SectionTitleSamples() {
    var expanded by remember { mutableStateOf(false) }
    val history = stringResource(Res.string.mobile_catalogue_design_history)
    PageSample {
        SectionTitle(title = stringResource(Res.string.mobile_catalogue_design_produce))
        SectionTitle(title = stringResource(Res.string.mobile_catalogue_design_dairy), count = 4)
        SectionTitle(title = stringResource(Res.string.mobile_catalogue_design_dairy), value = history)
        SectionTitle(
            title = stringResource(Res.string.mobile_catalogue_design_bought),
            action = stringResource(Res.string.mobile_catalogue_design_clear),
        )
        SectionTitle(
            title = stringResource(Res.string.location_today_family),
            action = stringResource(Res.string.location_today_open_map),
            opensScreen = true,
        )
        SectionTitle(title = history, count = 12, expanded = expanded, onExpandedChange = { expanded = it })
        SectionTitle(title = history, count = 12, expanded = true, onExpandedChange = {})
        SectionMoreRow(hidden = 7, section = history, onClick = {})
    }
}

/** Two rows as in a list, the last one short. The catalogue has no server, so each shows its icon instead of a picture. */
@Composable
internal fun PictureGridSamples() {
    val label = stringResource(Res.string.mobile_catalogue_design_swimming)
    val photo = GridPicture(label, model = null, fallback = Res.drawable.ic_file_image, onClick = {})
    val video = GridPicture(label, model = null, fallback = Res.drawable.ic_file_video_camera, video = true, onClick = {})
    PageSample {
        PictureGridRow(listOf(photo, video, photo), first = true, last = false)
        PictureGridRow(listOf(photo, photo), first = false, last = true)
        LargePictures(listOf(photo, photo, photo))
        PictureStrip(urls = List(2) { null }, label = label)
        PictureStrip(urls = List(7) { null }, label = label)
    }
}

@Composable
internal fun NextEventCardSamples() {
    val members = NhaTheme.colors.members
    PageSample {
        NextEventCard(
            startsIn = stringResource(Res.string.mobile_catalogue_design_next_event_in),
            title = stringResource(Res.string.mobile_catalogue_design_swimming),
            details = stringResource(Res.string.mobile_catalogue_design_next_event_details),
            members =
                listOf(
                    AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_anna), members.blue),
                    AvatarStackMember(stringResource(Res.string.mobile_catalogue_avatar_jan), members.green),
                ),
            onClick = {},
        )
    }
}

@Composable
internal fun FaceRowSamples() {
    val members = NhaTheme.colors.members
    PageSample {
        FaceRow(
            listOf(
                Face(
                    name = stringResource(Res.string.mobile_catalogue_avatar_tomek),
                    color = members.orange,
                    status = stringResource(Res.string.mobile_catalogue_design_face_work),
                    onClick = {},
                ),
                Face(
                    name = stringResource(Res.string.mobile_catalogue_design_ola),
                    color = members.pink,
                    status = stringResource(Res.string.mobile_catalogue_design_face_on_the_way),
                    onClick = {},
                ),
            ),
        )
    }
}

@Composable
internal fun OptionsSamples() {
    PanelSample { ListOptions(onDelete = {}) }
    PanelSample {
        DetailRow(
            text = stringResource(Res.string.mobile_catalogue_design_place),
            icon = Res.drawable.ic_map_pin,
            supporting = stringResource(Res.string.mobile_catalogue_design_swimming_place),
            onClick = {},
        )
        DetailRow(text = stringResource(Res.string.mobile_catalogue_design_milk_note), icon = Res.drawable.ic_file_text)
        val ola = stringResource(Res.string.mobile_catalogue_design_ola)
        listOf(false, true).forEach { continues ->
            SaidRow(
                name = ola,
                color = NhaTheme.colors.members.violet,
                time = stringResource(Res.string.mobile_catalogue_design_message_time),
                text = AnnotatedString(stringResource(Res.string.mobile_catalogue_design_message)),
                continues = continues,
                onClick = {},
            )
        }
    }
}

/** A list's options: what is used most as tiles, the rest as rows, and the red one last. */
@Composable
internal fun ListOptions(onDelete: () -> Unit) {
    var pinned by remember { mutableStateOf(true) }
    var unreadOnly by remember { mutableStateOf(false) }
    var sharedWithOla by remember { mutableStateOf(true) }
    OptionTiles(
        tiles =
            listOf(
                OptionTile(stringResource(Res.string.mobile_catalogue_design_shop), Res.drawable.ic_shopping_cart, onClick = {}),
                OptionTile(
                    label = stringResource(Res.string.mobile_catalogue_design_pin),
                    icon = Res.drawable.ic_pin,
                    selected = pinned,
                    onClick = { pinned = !pinned },
                ),
                OptionTile(
                    stringResource(Res.string.mobile_catalogue_design_history),
                    Res.drawable.ic_history,
                    count = 3,
                    onClick = {},
                ),
                OptionTile(stringResource(Res.string.mobile_catalogue_design_rename), Res.drawable.ic_pencil, onClick = {}),
            ),
    )
    OptionRow(
        text = stringResource(Res.string.mobile_catalogue_design_order),
        icon = Res.drawable.ic_list_ordered,
        value = stringResource(Res.string.mobile_catalogue_design_order_value),
        onClick = {},
    )
    OptionRow(
        text = stringResource(Res.string.mobile_catalogue_design_send_to_chat),
        icon = Res.drawable.ic_send,
        arrowDoes = true,
        onClick = {},
    )
    OptionSwitchRow(
        text = stringResource(Res.string.mobile_catalogue_design_unread_only),
        icon = Res.drawable.ic_inbox,
        checked = unreadOnly,
        onCheckedChange = { unreadOnly = it },
    )
    val ola = stringResource(Res.string.mobile_catalogue_design_ola)
    val violet = NhaTheme.colors.members.violet
    OptionSwitchRow(
        text = ola,
        checked = sharedWithOla,
        onCheckedChange = { sharedWithOla = it },
        lead = { Avatar(name = ola, color = violet) },
    )
    OptionRow(
        text = stringResource(Res.string.mobile_catalogue_design_who),
        icon = Res.drawable.ic_users,
        trailing = { AvatarStack(members = listOf(AvatarStackMember(ola, violet))) },
        onClick = {},
    )
    OptionRow(
        text = stringResource(Res.string.mobile_catalogue_design_delete_list),
        icon = Res.drawable.ic_trash_2,
        destructive = true,
        onClick = onDelete,
    )
}

/** An event's form under its name: the choices most often made as chips, the rest behind "add" chips. */
@Composable
internal fun EventForm() {
    var allDay by remember { mutableStateOf(false) }
    PanelLabel(
        text = stringResource(Res.string.mobile_catalogue_design_who),
        value = stringResource(Res.string.mobile_catalogue_design_ola),
    )
    WhoChips()
    OptionSwitchRow(
        text = stringResource(Res.string.mobile_catalogue_design_all_day),
        icon = Res.drawable.ic_sun,
        checked = allDay,
        onCheckedChange = { allDay = it },
    )
    PanelLabel(stringResource(Res.string.mobile_catalogue_design_add_more))
    ChipGroup {
        AddMoreChip(stringResource(Res.string.mobile_catalogue_design_place), icon = Res.drawable.ic_map_pin, onClick = {})
        AddMoreChip(stringResource(Res.string.mobile_catalogue_design_repeat), icon = Res.drawable.ic_repeat, onClick = {})
        AddMoreChip(stringResource(Res.string.mobile_catalogue_design_description), icon = Res.drawable.ic_file_text, onClick = {})
    }
}

@Composable
private fun WhoChips() {
    val everyone = stringResource(Res.string.mobile_catalogue_design_everyone)
    val ola = stringResource(Res.string.mobile_catalogue_design_ola)
    var chosen by remember { mutableStateOf(setOf(ola)) }

    fun choose(name: String) {
        chosen = if (name in chosen) chosen - name else chosen + name
    }
    ChipGroup {
        ChoiceChip(text = everyone, selected = everyone in chosen, onSelectedChange = { choose(everyone) })
        ChoiceChip(
            text = ola,
            selected = ola in chosen,
            onSelectedChange = { choose(ola) },
            leading = { Avatar(name = ola, color = NhaTheme.colors.members.violet, size = AvatarSize.Xs) },
        )
    }
}

/** A person's chip over a map, the facts of their panel, and the days and steps of their history. */
@Composable
private fun PersonSamples() {
    val ola = stringResource(Res.string.mobile_catalogue_design_ola)
    PersonChip(
        name = ola,
        detail = stringResource(Res.string.mobile_catalogue_design_face_on_the_way),
        onClick = {},
        avatar = { Avatar(name = ola, color = NhaTheme.colors.members.violet, size = AvatarSize.Xs) },
        modifier = Modifier.padding(horizontal = NhaSpacing.space3),
        icon = Res.drawable.ic_battery_low,
        iconLabel = stringResource(Res.string.location_states_battery),
    )
    FactRow(
        listOf(
            Fact(stringResource(Res.string.location_states_battery_percent, "64"), stringResource(Res.string.location_states_battery)),
            Fact(stringResource(Res.string.mobile_catalogue_design_time), stringResource(Res.string.mobile_catalogue_design_place)),
        ),
    )
    HistorySamples()
}

@Composable
private fun HistorySamples() {
    val weekdays = DayOfWeek.entries.reversed().map { stringResource(shortWeekday(it)) }
    var day by remember { mutableStateOf(2) }
    DayStrip(
        days = weekdays.mapIndexed { index, name -> StripDay(name, "${20 - index}", "$name ${20 - index}", today = index == 0) },
        selected = day,
        onSelect = { day = it },
    )
    val time = stringResource(Res.string.mobile_catalogue_design_time)
    TimelineRow(
        title = stringResource(Res.string.mobile_catalogue_design_swimming_place),
        value = time,
        first = true,
        last = false,
        dot = TimelineDot.Now,
    )
    TimelineRow(
        title = stringResource(Res.string.mobile_catalogue_design_face_on_the_way),
        value = time,
        first = false,
        last = false,
    )
    TimelineRow(
        title = stringResource(Res.string.mobile_catalogue_design_place),
        value = time,
        first = false,
        last = true,
        dot = TimelineDot.Unknown,
    )
}

@Composable
internal fun ChoicesSamples() {
    val orders =
        listOf(
            stringResource(Res.string.mobile_catalogue_design_order_value),
            stringResource(Res.string.mobile_catalogue_design_history),
        )
    var order by remember { mutableStateOf(orders.first()) }
    val choices: @Composable ColumnScope.() -> Unit = {
        WhoChips()
        ChipRow {
            orders.forEach { ChoiceChip(text = it, selected = it == order, onSelectedChange = { _ -> order = it }, onlyOne = true) }
            ChoiceChip(
                text = stringResource(Res.string.mobile_catalogue_design_repeat),
                selected = false,
                onSelectedChange = {},
                enabled = false,
            )
            ActiveFilterChip(text = stringResource(Res.string.mobile_catalogue_design_unread_only), onRemove = {})
            AddMoreChip(text = stringResource(Res.string.mobile_catalogue_design_add_more), onClick = {})
        }
        PersonSamples()
        ColourSamples()
        SegmentedControl(
            options = orders,
            selected = order,
            onSelectedChange = { order = it },
            optionLabel = { it },
            modifier = Modifier.padding(vertical = NhaSpacing.space2),
        )
    }
    PageSample(choices)
    PanelSample(choices)
}

/** A picked colour: on a folder's chip, a note's tile and the tiles that pick it. */
@Composable
private fun ColourSamples() {
    val members = NhaTheme.colors.members
    val name = stringResource(Res.string.mobile_catalogue_design_history)
    var picked by remember { mutableStateOf<Color?>(members.teal.color) }
    ChipRow { PlaceChip(text = name, icon = Res.drawable.ic_folder, onClick = {}, iconColour = members.green.color) }
    ScreenRow(title = name, lead = { LeadTile(Res.drawable.ic_file_text, colour = members.teal) })
    ColourTiles(
        tiles =
            listOf(
                ColourTile(stringResource(Res.string.notes_colour_none), null, selected = picked == null) { picked = null },
                ColourTile(stringResource(Res.string.common_colours_red), members.red.color, picked == members.red.color) {
                    picked = members.red.color
                },
                ColourTile(stringResource(Res.string.common_colours_teal), members.teal.color, picked == members.teal.color) {
                    picked = members.teal.color
                },
            ),
    )
}

@Preview
@Composable
private fun PartsPreview() {
    ComponentPreview {
        ScreenRowSamples()
        SectionTitleSamples()
        OptionsSamples()
        ChoicesSamples()
    }
}
