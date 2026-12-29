package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.filterNotNull

/**
 * What a [ScreenLayout] and its [Dock] know of each other: how far the dock's panel is open, how much
 * of the screen's foot the dock takes, and how to close the panel from the screen. The layout makes it.
 */
@Stable
class DockState internal constructor() {
    /** How much of the panel shows, from 0 (closed) to 1 (open). */
    internal var openShare by mutableFloatStateOf(0f)

    /** Whether a panel is open or on its way out. */
    internal var panelShown by mutableStateOf(false)

    /** The dock's height with no [DockPanel], its insets and its [RestingPanel] included. */
    internal var dockHeight by mutableIntStateOf(0)

    /** The height of the next step above the dock, 0 without one. */
    internal var nextStepHeight by mutableIntStateOf(0)

    /** The header's height, which full-screen content keeps clear of. */
    internal var headerHeight by mutableIntStateOf(0)

    /**
     * The dock's panel. Kept here, as a [Dock] composed anew while its panel closes must still finish the move and do what
     * waits for it ([closeThen]).
     */
    internal var panelLayer: DockPanelLayer? = null

    /** Asks the open panel to close, as Back does. */
    internal var close: () -> Unit by mutableStateOf({})

    /**
     * Closes the open panel, then does [act] once the panel is gone, so what it opens never shows over a panel still
     * closing. Tapped again meanwhile, only the last [act] is done. With no panel open it acts at once.
     */
    fun closeThen(act: () -> Unit) = closeAndAct(act)

    internal var closeAndAct: (act: () -> Unit) -> Unit by mutableStateOf({ it() })

    /** Does what Back does in the dock: ends the typing, else closes the panel's topmost layer, else folds the resting panel. */
    internal var back: () -> Unit by mutableStateOf({})

    /** What the end of a list must scroll clear of, in pixels. It stays the same while a panel is open. */
    internal val restingHeight: Int get() = dockHeight + nextStepHeight
}

/** The state of the [Dock] around a panel and its row; one with no panel outside any dock. */
val LocalDockState = staticCompositionLocalOf { DockState() }

/** What a panel's option does when tapped: the panel closes, then it does [act] ([DockState.closeThen]). */
@Composable
fun closeThen(act: () -> Unit): () -> Unit {
    val dock = LocalDockState.current
    return { dock.closeThen(act) }
}

/** Whether an open panel has the dock to itself, so the screen's own field and right place are away behind its cross. */
internal val LocalDockFieldHidden = compositionLocalOf { false }

/** Closes the panel open above the dock's row, whose left place is then a cross; null while none is open. */
internal val LocalDockClose = compositionLocalOf<(() -> Unit)?> { null }

/**
 * The dock: every action of a screen, at its bottom (docs/mobile-app/ui-guidelines.md, sections 2 to 4).
 * A [ScreenLayout] places it.
 *
 * - [row] is its one row of three places: a [DockFieldRow], a [DockWritingRow], a [DockMessageRow], a [DockButtonRow] or a
 *   [DockTryAgainRow].
 * - [tabs], on main screens only, show under the row. They hide while typing and while the panel has a
 *   row of its own, unless it stands on them.
 * - [panel] opens upwards from the row: options, details, a form or a question. The row's left place is a
 *   cross while it is open, and a [DockFieldRow] shows nothing else, unless the panel [DockPanel.keepsTyping]. Setting it
 *   to null closes it. What it takes the place of goes and comes back gradually with it ([DockTrade]).
 * - [resting], on a screen whose content is a map, rests above the row while no [panel] is open, and never takes
 *   more than half the screen with the dock. The tabs step aside with it in [PanelView.OnlyMap].
 * - [nextStep] and the [snackbar] share the place just above the dock: a snackbar first, and no next step
 *   while a panel is open or the member types.
 *
 * Back closes one layer at a time: the keyboard, then the panel, then the resting panel's view, then the screen. A swipe down on the
 * panel, a tap outside it and the cross close it too. A panel with unsaved changes asks first, in its
 * own place, and the cross and Back return from the question to the form. Only its wide button closes a
 * locked panel.
 *
 * It keeps clear of the navigation bar, the keyboard and a cutout, and never grows past the height it is
 * given: a taller panel scrolls. It needs a bounded height, which a [ScreenLayout] gives it.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun Dock(
    state: DockState,
    modifier: Modifier = Modifier,
    panel: DockPanel? = null,
    resting: RestingPanel? = null,
    tabs: List<DockTab> = emptyList(),
    nextStep: DockNextStep? = null,
    snackbar: SnackbarHostState? = null,
    row: @Composable () -> Unit,
) {
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val textInput = remember { TextInputSessions() }
    val layer = rememberDockPanelLayer(state, panel)

    fun stopTyping() {
        keyboard?.hide()
        focusManager.clearFocus()
    }

    fun goBack() {
        when {
            textInput.active -> stopTyping()
            panel != null -> layer.close()
            else -> resting?.back()
        }
    }
    SideEffect {
        state.close = layer::close
        state.closeAndAct = layer::closeThen
        layer.stopTyping = ::stopTyping
        state.back = ::goBack
    }

    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = textInput.active || panel != null || resting?.takesBack == true,
        onBackCompleted = ::goBack,
    )
    // Before the panel's own content, so a form may still take the focus as it opens. A form that closes lets go of it at
    // once, not when it is gone, so the tabs come back as it sinks.
    LaunchedEffect(panel?.key) { if (layer.shown?.keepsTyping == false) stopTyping() }
    ClearFocusWithKeyboard()

    val shown = layer.shown
    val typing = textInput.active
    val panelRow = layer.row
    val closing = shown != null && panel == null
    val trade = remember(state) { DockTrade(state) }
    // What a panel took the place of is composed only while some of it still shows.
    val covered by remember(state) { derivedStateOf { state.panelShown && state.openShare == 1f } }
    val rowGivesWay = shown != null && (panelRow != null || shown.standsOnTabs)
    var tabsWereThere by remember { mutableStateOf(false) }
    // Typing that ends with its panel, as what the field found closes, brings the tabs back as the panel sinks.
    val tabsComeBack = remember(closing) { closing && !tabsWereThere }
    // A question about the panel's changes has the dock to itself, also where the panel stands on the tabs.
    val rowTakesTabs = panelRow != null && (layer.asking || shown?.standsOnTabs != true)
    val tabsGiveWay = shown != null && (rowTakesTabs || tabsComeBack)
    val swap = panel?.swap
    val room = remember { DockRoom() }
    val rests = resting != null && shown == null
    // Typing in a panel with a row of its own doesn't hide them at once: they are on their way out already, or back in.
    val hiddenByTyping = typing && !(rowTakesTabs && tabsWereThere)
    val tabsFit = tabs.isNotEmpty() && !hiddenByTyping && resting?.view != PanelView.OnlyMap
    // Tabs that were away as a panel opened, as the member was typing, wait until it closes.
    val showTabs = tabsFit && !(tabsGiveWay && (covered || (!closing && !tabsWereThere)))
    // Under a panel that covers them they count as there, so they come back with it as it is dragged down.
    SideEffect { tabsWereThere = showTabs || (tabsGiveWay && covered) }
    InterceptPlatformTextInput(textInput) {
        CompositionLocalProvider(LocalDesignSurface provides DesignSurface.Dock, LocalDockState provides state) {
            Column(
                modifier =
                    with(room) { modifier.noted() }
                        .fillMaxWidth()
                        .windowInsetsPadding(DockInsets.only(WindowInsetsSides.Horizontal))
                        .padding(horizontal = NhaSpacing.space2),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                AboveDock(
                    snackbar = snackbar,
                    nextStep = nextStep?.takeIf { panel == null && !typing },
                    // Kept while a panel is open or the member types, so the list behind doesn't move.
                    onNextStepHeight = { state.nextStepHeight = it },
                    hasNextStep = nextStep != null,
                )
                Box(
                    modifier =
                        with(room) { Modifier.weight(1f, fill = false).atMostHalf(rests && !typing) }
                            .restingHeight(state, atRest = shown == null)
                            .windowInsetsPadding(DockInsets.only(WindowInsetsSides.Bottom))
                            .padding(bottom = NhaSpacing.space2)
                            .then(swap?.let { Modifier.swapArea(it) } ?: Modifier),
                ) {
                    DockSurface(open = shown != null || (rests && resting.view != PanelView.OnlyMap)) {
                        if (resting != null && !(shown != null && covered)) {
                            // Without a weight once a panel is open, which would else get only half of the room.
                            RestingPanelContent(
                                panel = resting.takeIf { !typing || it.onClose != null },
                                modifier =
                                    with(trade) {
                                        (if (rests) Modifier.weight(1f, fill = false) else Modifier)
                                            .restingPanel(givesWay = !rests)
                                            .usable(rests || closing)
                                    },
                            )
                        }
                        if (shown != null) {
                            DockPanelContent(
                                layer = layer,
                                panel = shown,
                                trade = trade,
                                modifier =
                                    Modifier
                                        .weight(
                                            1f,
                                            fill = false,
                                        ).then(if (shown.fullHeight) Modifier.fillMaxHeight() else Modifier),
                            )
                        }
                        trade.Rows(
                            givesWay = rowGivesWay,
                            closing = closing,
                            screenRow =
                                if (rowGivesWay && covered) {
                                    null
                                } else {
                                    {
                                        // On its way out it stays as it was.
                                        val above = panel?.takeUnless { rowGivesWay }
                                        val close =
                                            when {
                                                above == null -> resting?.onClose
                                                above.locked -> null
                                                else -> layer::close
                                            }
                                        CompositionLocalProvider(
                                            LocalDockClose provides close,
                                            LocalDockFieldHidden provides (above != null && !above.keepsTyping),
                                            content = row,
                                        )
                                    }
                                },
                            panelRow =
                                panelRow?.let {
                                    {
                                        key(shown?.key, layer.asking) {
                                            CompositionLocalProvider(
                                                LocalDockClose provides if (shown?.locked == true) null else layer::close,
                                                LocalDockPanelRow provides true,
                                                LocalDockPanelCloses provides closing,
                                                content = it,
                                            )
                                        }
                                    }
                                },
                        )
                        if (showTabs) {
                            DockTabs(tabs, with(trade) { Modifier.tabs(tabsGiveWay).usable(!tabsGiveWay || closing) })
                        }
                    }
                    if (swap != null) LiftedTile(swap)
                }
            }
        }
    }
}

/** The dock's rounded surface: see-through over the list, solid once a panel is [open]. */
@Composable
private fun DockSurface(
    open: Boolean,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.dock)
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .then(NhaTheme.shadows.lg.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .clip(shape)
                .background(if (open) colors.popover else colors.dock)
                .border(NhaBorderWidth.borderWidth, colors.dockBorder, shape)
                // A tap between the controls must not reach the list or the scrim behind.
                .pointerInput(Unit) {},
        content = content,
    )
}

/** The system bars, the cutout and the keyboard, which pushes the dock up. */
private val DockInsets: WindowInsets
    @Composable get() = WindowInsets.navigationBars.union(WindowInsets.displayCutout).union(WindowInsets.ime)

/** Tells [state] the dock's height whenever no panel is in it. */
@Composable
private fun Modifier.restingHeight(
    state: DockState,
    atRest: Boolean,
): Modifier {
    var height by remember { mutableIntStateOf(0) }
    val rests by rememberUpdatedState(atRest)
    LaunchedEffect(state) {
        snapshotFlow { height.takeIf { rests } }.filterNotNull().collect { state.dockHeight = it }
    }
    return onSizeChanged {
        height = it.height
        // In the same frame, so a list isn't drawn once with the wrong padding.
        if (rests) state.dockHeight = it.height
    }
}

/** Android's Back closes the keyboard by itself but leaves the field focused: the field lets go with it. */
@Composable
private fun ClearFocusWithKeyboard() {
    val focusManager = LocalFocusManager.current
    val density = LocalDensity.current
    val ime = WindowInsets.ime
    val open by remember(ime, density) { derivedStateOf { ime.getBottom(density) > 0 } }
    var wasOpen by remember { mutableStateOf(false) }
    LaunchedEffect(open) {
        if (wasOpen && !open) focusManager.clearFocus()
        wasOpen = open
    }
}
