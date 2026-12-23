package com.nothomealone.ui.catalogue

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_sections_alert
import com.nothomealone.resources.mobile_catalogue_sections_avatar
import com.nothomealone.resources.mobile_catalogue_sections_avatar_stack
import com.nothomealone.resources.mobile_catalogue_sections_badge
import com.nothomealone.resources.mobile_catalogue_sections_bottom_sheet
import com.nothomealone.resources.mobile_catalogue_sections_button
import com.nothomealone.resources.mobile_catalogue_sections_card
import com.nothomealone.resources.mobile_catalogue_sections_checkbox
import com.nothomealone.resources.mobile_catalogue_sections_chip
import com.nothomealone.resources.mobile_catalogue_sections_choices
import com.nothomealone.resources.mobile_catalogue_sections_count
import com.nothomealone.resources.mobile_catalogue_sections_date_grid
import com.nothomealone.resources.mobile_catalogue_sections_dialog
import com.nothomealone.resources.mobile_catalogue_sections_dock
import com.nothomealone.resources.mobile_catalogue_sections_dock_panel
import com.nothomealone.resources.mobile_catalogue_sections_dot
import com.nothomealone.resources.mobile_catalogue_sections_empty_state
import com.nothomealone.resources.mobile_catalogue_sections_fab
import com.nothomealone.resources.mobile_catalogue_sections_face_row
import com.nothomealone.resources.mobile_catalogue_sections_field
import com.nothomealone.resources.mobile_catalogue_sections_icon_button
import com.nothomealone.resources.mobile_catalogue_sections_input
import com.nothomealone.resources.mobile_catalogue_sections_item_form
import com.nothomealone.resources.mobile_catalogue_sections_list_row
import com.nothomealone.resources.mobile_catalogue_sections_menu
import com.nothomealone.resources.mobile_catalogue_sections_meter
import com.nothomealone.resources.mobile_catalogue_sections_next_event_card
import com.nothomealone.resources.mobile_catalogue_sections_next_step
import com.nothomealone.resources.mobile_catalogue_sections_offline_banner
import com.nothomealone.resources.mobile_catalogue_sections_options
import com.nothomealone.resources.mobile_catalogue_sections_picture_grid
import com.nothomealone.resources.mobile_catalogue_sections_progress_bar
import com.nothomealone.resources.mobile_catalogue_sections_pull_to_refresh
import com.nothomealone.resources.mobile_catalogue_sections_radio
import com.nothomealone.resources.mobile_catalogue_sections_screen_layout
import com.nothomealone.resources.mobile_catalogue_sections_screen_row
import com.nothomealone.resources.mobile_catalogue_sections_screen_states
import com.nothomealone.resources.mobile_catalogue_sections_section_title
import com.nothomealone.resources.mobile_catalogue_sections_segmented_control
import com.nothomealone.resources.mobile_catalogue_sections_setting_rows
import com.nothomealone.resources.mobile_catalogue_sections_skeleton
import com.nothomealone.resources.mobile_catalogue_sections_snackbar
import com.nothomealone.resources.mobile_catalogue_sections_spinner
import com.nothomealone.resources.mobile_catalogue_sections_switch
import com.nothomealone.resources.mobile_catalogue_sections_time_wheel
import com.nothomealone.resources.mobile_catalogue_sections_top_bar
import com.nothomealone.resources.mobile_catalogue_theme_auto
import com.nothomealone.resources.mobile_catalogue_theme_dark
import com.nothomealone.resources.mobile_catalogue_theme_label
import com.nothomealone.resources.mobile_catalogue_theme_light
import com.nothomealone.resources.mobile_catalogue_title
import com.nothomealone.ui.components.AlertSamples
import com.nothomealone.ui.components.AvatarSamples
import com.nothomealone.ui.components.AvatarStackSamples
import com.nothomealone.ui.components.BadgeSamples
import com.nothomealone.ui.components.BottomSheetSamples
import com.nothomealone.ui.components.ButtonSamples
import com.nothomealone.ui.components.CardSamples
import com.nothomealone.ui.components.CheckboxSamples
import com.nothomealone.ui.components.ChipSamples
import com.nothomealone.ui.components.CountSamples
import com.nothomealone.ui.components.DialogSamples
import com.nothomealone.ui.components.DotSamples
import com.nothomealone.ui.components.EmptyStateSamples
import com.nothomealone.ui.components.FabSamples
import com.nothomealone.ui.components.FieldSamples
import com.nothomealone.ui.components.IconButtonSamples
import com.nothomealone.ui.components.InputSamples
import com.nothomealone.ui.components.ListRowSamples
import com.nothomealone.ui.components.MenuSamples
import com.nothomealone.ui.components.OfflineBannerSamples
import com.nothomealone.ui.components.ProgressBarSamples
import com.nothomealone.ui.components.PullToRefreshSamples
import com.nothomealone.ui.components.RadioSamples
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.SegmentedControlSamples
import com.nothomealone.ui.components.SkeletonSamples
import com.nothomealone.ui.components.SnackbarSamples
import com.nothomealone.ui.components.SpinnerSamples
import com.nothomealone.ui.components.SwitchSamples
import com.nothomealone.ui.components.TimeWheelSamples
import com.nothomealone.ui.components.TopBarSamples
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** The debug build's component catalogue route. */
@Serializable
data object ComponentCatalogue

/** One component on the catalogue: its heading and its samples, under a [key] screenshots are named by. */
internal class CatalogueEntry(
    val key: String,
    val title: StringResource,
    val samples: @Composable () -> Unit,
)

/** Every component: the old design's in its component board order, then the new design's. */
internal val catalogueEntries: List<CatalogueEntry> =
    listOf(
        CatalogueEntry("button", Res.string.mobile_catalogue_sections_button) { ButtonSamples() },
        CatalogueEntry("icon-button", Res.string.mobile_catalogue_sections_icon_button) { IconButtonSamples() },
        CatalogueEntry("fab", Res.string.mobile_catalogue_sections_fab) { FabSamples() },
        CatalogueEntry("input", Res.string.mobile_catalogue_sections_input) { InputSamples() },
        CatalogueEntry("field", Res.string.mobile_catalogue_sections_field) { FieldSamples() },
        CatalogueEntry("switch", Res.string.mobile_catalogue_sections_switch) { SwitchSamples() },
        CatalogueEntry("checkbox", Res.string.mobile_catalogue_sections_checkbox) { CheckboxSamples() },
        CatalogueEntry("radio", Res.string.mobile_catalogue_sections_radio) { RadioSamples() },
        CatalogueEntry("segmented-control", Res.string.mobile_catalogue_sections_segmented_control) {
            SegmentedControlSamples()
        },
        CatalogueEntry("chip", Res.string.mobile_catalogue_sections_chip) { ChipSamples() },
        CatalogueEntry("badge", Res.string.mobile_catalogue_sections_badge) { BadgeSamples() },
        CatalogueEntry("count", Res.string.mobile_catalogue_sections_count) { CountSamples() },
        CatalogueEntry("dot", Res.string.mobile_catalogue_sections_dot) { DotSamples() },
        CatalogueEntry("avatar", Res.string.mobile_catalogue_sections_avatar) { AvatarSamples() },
        CatalogueEntry("avatar-stack", Res.string.mobile_catalogue_sections_avatar_stack) { AvatarStackSamples() },
        CatalogueEntry("card", Res.string.mobile_catalogue_sections_card) { CardSamples() },
        CatalogueEntry("list-row", Res.string.mobile_catalogue_sections_list_row) { ListRowSamples() },
        CatalogueEntry("top-bar", Res.string.mobile_catalogue_sections_top_bar) { TopBarSamples() },
        CatalogueEntry("alert", Res.string.mobile_catalogue_sections_alert) { AlertSamples() },
        CatalogueEntry("offline-banner", Res.string.mobile_catalogue_sections_offline_banner) { OfflineBannerSamples() },
        CatalogueEntry("empty-state", Res.string.mobile_catalogue_sections_empty_state) { EmptyStateSamples() },
        CatalogueEntry("bottom-sheet", Res.string.mobile_catalogue_sections_bottom_sheet) { BottomSheetSamples() },
        CatalogueEntry("dialog", Res.string.mobile_catalogue_sections_dialog) { DialogSamples() },
        CatalogueEntry("menu", Res.string.mobile_catalogue_sections_menu) { MenuSamples() },
        CatalogueEntry("snackbar", Res.string.mobile_catalogue_sections_snackbar) { SnackbarSamples() },
        CatalogueEntry("progress-bar", Res.string.mobile_catalogue_sections_progress_bar) { ProgressBarSamples() },
        CatalogueEntry("spinner", Res.string.mobile_catalogue_sections_spinner) { SpinnerSamples() },
        CatalogueEntry("skeleton", Res.string.mobile_catalogue_sections_skeleton) { SkeletonSamples() },
        CatalogueEntry("pull-to-refresh", Res.string.mobile_catalogue_sections_pull_to_refresh) { PullToRefreshSamples() },
        CatalogueEntry("time-wheel", Res.string.mobile_catalogue_sections_time_wheel) { TimeWheelSamples() },
        // The new design's parts (docs/mobile-app/ui-guidelines.md); the ones above go once every screen has moved.
        CatalogueEntry("screen-layout", Res.string.mobile_catalogue_sections_screen_layout) { ScreenLayoutSamples() },
        CatalogueEntry("dock", Res.string.mobile_catalogue_sections_dock) { DockSamples() },
        CatalogueEntry("dock-panel", Res.string.mobile_catalogue_sections_dock_panel) { DockPanelSamples() },
        CatalogueEntry("next-step", Res.string.mobile_catalogue_sections_next_step) { NextStepSamples() },
        CatalogueEntry("screen-row", Res.string.mobile_catalogue_sections_screen_row) { ScreenRowSamples() },
        CatalogueEntry("setting-rows", Res.string.mobile_catalogue_sections_setting_rows) { SettingRowSamples() },
        CatalogueEntry("meter", Res.string.mobile_catalogue_sections_meter) { MeterSamples() },
        CatalogueEntry("date-grid", Res.string.mobile_catalogue_sections_date_grid) { DateGridSamples() },
        CatalogueEntry("section-title", Res.string.mobile_catalogue_sections_section_title) { SectionTitleSamples() },
        CatalogueEntry("picture-grid", Res.string.mobile_catalogue_sections_picture_grid) { PictureGridSamples() },
        CatalogueEntry("next-event-card", Res.string.mobile_catalogue_sections_next_event_card) { NextEventCardSamples() },
        CatalogueEntry("face-row", Res.string.mobile_catalogue_sections_face_row) { FaceRowSamples() },
        CatalogueEntry("options", Res.string.mobile_catalogue_sections_options) { OptionsSamples() },
        CatalogueEntry("choices", Res.string.mobile_catalogue_sections_choices) { ChoicesSamples() },
        CatalogueEntry("item-form", Res.string.mobile_catalogue_sections_item_form) { ItemFormSamples() },
        CatalogueEntry("screen-states", Res.string.mobile_catalogue_sections_screen_states) { ScreenStatesSamples() },
    )

/**
 * Every component of the design system in one scrolling page, with a theme switch of its own, so
 * they can be checked against the design's component board on a phone. Only the debug build opens it.
 */
@Composable
fun ComponentCatalogueScreen() {
    var mode by rememberSaveable { mutableStateOf(ThemeMode.Auto) }
    NhaTheme(mode) {
        Column(
            modifier =
                Modifier
                    .fillMaxSize()
                    .background(NhaTheme.colors.background)
                    .safeDrawingPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Text(
                text = stringResource(Res.string.mobile_catalogue_title),
                style = NhaTheme.typography.pageTitle,
                modifier = Modifier.semantics { heading() },
            )
            ThemeModePicker(mode = mode, onModeChange = { mode = it })
            catalogueEntries.forEach { entry ->
                CatalogueSectionTitle(stringResource(entry.title))
                entry.samples()
            }
        }
    }
}

@Composable
private fun ThemeModePicker(
    mode: ThemeMode,
    onModeChange: (ThemeMode) -> Unit,
) {
    val labels =
        mapOf(
            ThemeMode.Auto to stringResource(Res.string.mobile_catalogue_theme_auto),
            ThemeMode.Light to stringResource(Res.string.mobile_catalogue_theme_light),
            ThemeMode.Dark to stringResource(Res.string.mobile_catalogue_theme_dark),
        )
    CatalogueSectionTitle(stringResource(Res.string.mobile_catalogue_theme_label))
    SegmentedControl(
        options = ThemeMode.entries,
        selected = mode,
        onSelectedChange = onModeChange,
        optionLabel = { labels.getValue(it) },
    )
}

@Composable
private fun CatalogueSectionTitle(text: String) {
    Text(
        text = text,
        style = NhaTheme.typography.sectionTitle,
        color = NhaTheme.colors.foreground,
        modifier = Modifier.padding(top = NhaSpacing.space4).semantics { heading() },
    )
}
