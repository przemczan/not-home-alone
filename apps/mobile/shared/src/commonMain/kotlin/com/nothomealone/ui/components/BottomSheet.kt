package com.nothomealone.ui.components

import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.exclude
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusTarget
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.PlatformTextInputInterceptor
import androidx.compose.ui.platform.PlatformTextInputMethodRequest
import androidx.compose.ui.platform.PlatformTextInputSession
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.composeunstyled.DragHandle
import com.composeunstyled.DrawerPlacement
import com.composeunstyled.DrawerPresentation
import com.composeunstyled.DrawerSnapPoint
import com.composeunstyled.DrawerSnapPoints
import com.composeunstyled.DrawerValueChange
import com.composeunstyled.Overlay
import com.composeunstyled.Panel
import com.composeunstyled.Text
import com.composeunstyled.UnstyledDrawer
import com.composeunstyled.UnstyledDrawerState
import com.composeunstyled.Viewport
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.mobile_catalogue_theme_auto
import com.nothomealone.resources.mobile_catalogue_theme_dark
import com.nothomealone.resources.mobile_catalogue_theme_label
import com.nothomealone.resources.mobile_catalogue_theme_light
import com.nothomealone.resources.mobile_components_bottom_sheet_close
import com.nothomealone.resources.mobile_components_bottom_sheet_handle_lowest
import com.nothomealone.resources.mobile_components_bottom_sheet_handle_middle
import com.nothomealone.resources.mobile_components_bottom_sheet_handle_top
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.ui.theme.tappable
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/** Where a [BottomSheet] rests. */
enum class BottomSheetValue {
    /** Off screen. */
    Hidden,

    /** Half the window, or the whole sheet when it is shorter. */
    Partial,

    /** The whole sheet, at most the window's height below the status bar. */
    Expanded,
}

/**
 * The state of a [BottomSheet], on Unstyled's drawer state: where it rests and where it is going.
 * Move it with [show], [expand] and [hide]; create it with [rememberBottomSheetState].
 */
@Stable
class BottomSheetState internal constructor(
    initialValue: BottomSheetValue,
    /** A long form's sheet: it opens expanded, full height, with no partial stop. */
    val fullHeight: Boolean,
) {
    internal val drawerState =
        UnstyledDrawerState(
            initialValue = initialValue,
            snapPoints =
                DrawerSnapPoints {
                    BottomSheetValue.Hidden at DrawerSnapPoint.Zero
                    if (!fullHeight) BottomSheetValue.Partial at DrawerSnapPoint { viewport, _ -> viewport / 2 }
                    BottomSheetValue.Expanded at DrawerSnapPoint.ContentSize
                },
        )

    /** Where the sheet rests now. */
    val currentValue: BottomSheetValue get() = drawerState.currentValue

    /** Where the sheet is going, or [currentValue] when it is still. */
    val targetValue: BottomSheetValue get() = drawerState.targetValue

    /** Whether any of the sheet is on screen or on its way. */
    val isVisible: Boolean get() = currentValue != BottomSheetValue.Hidden || targetValue != BottomSheetValue.Hidden

    /** Opens the sheet: partly, or expanded for a [fullHeight] sheet. */
    suspend fun show() {
        drawerState.animateTo(if (fullHeight) BottomSheetValue.Expanded else BottomSheetValue.Partial)
    }

    /** Opens the sheet to its full height. */
    suspend fun expand() {
        drawerState.animateTo(BottomSheetValue.Expanded)
    }

    /** Closes the sheet; [BottomSheet]'s onDismiss follows once it is off screen. */
    suspend fun hide() {
        drawerState.animateTo(BottomSheetValue.Hidden)
    }
}

/**
 * Remembers a [BottomSheetState] starting at [initialValue]. A [fullHeight] sheet, for a long form,
 * has no partial stop: it opens expanded and fills the window below the status bar.
 */
@Composable
fun rememberBottomSheetState(
    initialValue: BottomSheetValue = BottomSheetValue.Hidden,
    fullHeight: Boolean = false,
): BottomSheetState {
    val state = remember(fullHeight) { BottomSheetState(initialValue, fullHeight) }
    val reducedMotion = NhaTheme.reducedMotion
    SideEffect {
        state.drawerState.animationSpec = sheetMotion(reducedMotion, NhaDuration.durationSlow)
        state.drawerState.dismissAnimationSpec = sheetMotion(reducedMotion, NhaDuration.durationExit)
    }
    return state
}

private fun sheetMotion(
    reducedMotion: Boolean,
    durationMillis: Int,
): AnimationSpec<Float> = if (reducedMotion) snap() else tween(durationMillis, easing = NhaEasing.easeSheet)

/**
 * A modal sheet that rises from the bottom of the window, on Unstyled Drawer: a grab handle, an
 * optional [title] (a heading, and the pane title screen readers name the sheet by) with a close
 * button, the [content], which scrolls when taller than the sheet, and an optional [footer] above a
 * hairline, such as a Save button. With [scrollContent] false the content scrolls itself instead, as a
 * lazy list does: in a full-height sheet it is given the sheet's height, less the title and footer, to
 * share with `Modifier.weight`. It rests where [state] says: [BottomSheetValue.Partial] or
 * [BottomSheetValue.Expanded], and the handle and a drag move it between them.
 *
 * The sheet draws edge to edge: it pads the navigation bar at its bottom, the keyboard pushes it up,
 * and expanded it stays below the status bar. The content isn't padded sideways, so rows reach the
 * edges; pad text by NhaSpacing.space5 as the title is.
 *
 * A swipe down, a tap on the scrim, the close button and Back close it; [onDismiss] is called once it
 * is off screen, however it was closed. Back first closes the keyboard while a text field in the
 * sheet is being edited. With [dismissable] false, for a blocking question (docs/mobile-app/decisions/
 * 0015), none of those close it and there is no close button: the content's own buttons call
 * [BottomSheetState.hide]. Given [onDismissBlocked], such a sheet keeps its close button, and Back, the
 * close button, a tap on the scrim and a swipe down call it instead of closing: a form with unsaved
 * changes asks there whether to discard them. With [closeButton] false the title row has no close button,
 * as on a sheet whose own buttons are the way out, such as the recovery codes' Done.
 *
 * Given a [snackbar], its snackbars show over the sheet's foot, for a sheet that stands for an item's
 * screen, such as a task's: the screen's own snackbar would be under the sheet.
 */
@Composable
fun BottomSheet(
    state: BottomSheetState,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    title: String? = null,
    dismissable: Boolean = true,
    onDismissBlocked: (() -> Unit)? = null,
    closeButton: Boolean = true,
    footer: (@Composable () -> Unit)? = null,
    scrollContent: Boolean = true,
    snackbar: SnackbarHostState? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val scope = rememberCoroutineScope()
    val currentOnDismiss by rememberUpdatedState(onDismiss)
    val blocked = if (dismissable) null else onDismissBlocked
    val hide: () -> Unit = { scope.launch { state.hide() } }
    SideEffect {
        // A blocking sheet still moves between its open stops, but only our own code may hide it.
        state.drawerState.confirmValueChange = { change ->
            val allowed =
                dismissable || change.targetValue != BottomSheetValue.Hidden ||
                    change.reason == DrawerValueChange.Reason.Programmatic
            if (!allowed) blocked?.invoke()
            allowed
        }
    }
    val overlayColor = NhaTheme.colors.overlay
    val reducedMotion = NhaTheme.reducedMotion

    // Unstyled keeps a hidden drawer laid out in place, where it would take the parent's whole size, so
    // the drawer is only composed while the sheet is on screen or moving; onDismiss follows its leaving.
    val shown = state.isVisible || !state.drawerState.isIdle
    var wasShown by remember { mutableStateOf(false) }
    LaunchedEffect(shown) {
        if (shown) {
            wasShown = true
        } else if (wasShown) {
            wasShown = false
            currentOnDismiss()
        }
    }
    if (!shown) return

    UnstyledDrawer(
        state = state.drawerState,
        placement = DrawerPlacement.Bottom,
        presentation = DrawerPresentation.Modal,
        // Back is ours (see SheetBackHandling): Unstyled's own handler closes the sheet with the keyboard up.
        dismissOnNavigateBack = false,
        dismissOnClickOutside = dismissable || blocked != null,
        overlay = {
            Overlay(
                modifier = Modifier.fillMaxSize().background(overlayColor),
                enter = if (reducedMotion) fadeIn(snap()) else fadeIn(tween(NhaDuration.durationSlow, easing = NhaEasing.easeSheet)),
                exit = if (reducedMotion) fadeOut(snap()) else fadeOut(tween(NhaDuration.durationExit, easing = NhaEasing.easeSheet)),
            )
        },
    ) {
        Viewport<BottomSheetValue>(
            modifier = Modifier.fillMaxSize(),
            // Expanded stays below the status bar; the keyboard pushes the sheet up.
            windowInsets = WindowInsets.statusBars.union(WindowInsets.ime),
        ) {
            Panel(modifier = modifier.fillMaxWidth().then(if (state.fullHeight) Modifier.fillMaxHeight() else Modifier)) {
                val bottomInsets = WindowInsets.navigationBars.exclude(WindowInsets.ime).only(WindowInsetsSides.Bottom)
                Box {
                    SheetBackHandling(
                        state = state,
                        dismissable = dismissable,
                        onHide = hide,
                        onBlocked = blocked,
                    ) { backModifier ->
                        BottomSheetSurface(
                            title = title,
                            onClose =
                                if (!closeButton) {
                                    null
                                } else if (dismissable) {
                                    hide
                                } else {
                                    blocked
                                },
                            fullHeight = state.fullHeight,
                            footer = footer,
                            scrollContent = scrollContent,
                            bottomInsets = bottomInsets,
                            dragHandle = { DragHandle(modifier = Modifier.fillMaxWidth()) { GrabHandle() } },
                            modifier = backModifier,
                            content = content,
                        )
                    }
                    if (snackbar != null) {
                        SnackbarHost(
                            state = snackbar,
                            modifier = Modifier.align(Alignment.BottomCenter).windowInsetsPadding(bottomInsets),
                        )
                    }
                }
            }
        }
    }
}

/**
 * Back for the sheet, in the order of docs/mobile-app/decisions/0013: the keyboard first, then the
 * sheet. Unstyled's Back dismisses the drawer even with the keyboard up (a known issue on Android
 * 14+), so the drawer's own handling is off and this one takes Back from both paths: the Back and
 * Escape keys reaching the sheet, and the system back through a NavigationEventHandler (predictive
 * back delivers no key). While a text field inside the sheet holds an input session, which
 * [InterceptPlatformTextInput] sees start and end whatever the field is, Back moves focus to the sheet
 * itself, which ends the session and hides the keyboard. Otherwise it hides a [dismissable] sheet,
 * and calls a blocking one's [onBlocked], or does nothing, so the screen under it doesn't go back either.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun SheetBackHandling(
    state: BottomSheetState,
    dismissable: Boolean,
    onHide: () -> Unit,
    onBlocked: (() -> Unit)?,
    content: @Composable (Modifier) -> Unit,
) {
    val textInput = remember { TextInputSessions() }
    val sheetFocus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current

    fun back() {
        if (textInput.active) {
            keyboard?.hide()
            sheetFocus.requestFocus()
        } else if (dismissable) {
            onHide()
        } else {
            onBlocked?.invoke()
        }
    }

    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = state.isVisible,
        onBackCompleted = ::back,
    )
    // Focus inside the sheet once it is on screen, so the Back and Escape keys reach it.
    LaunchedEffect(state) {
        snapshotFlow { state.currentValue != BottomSheetValue.Hidden }.first { it }
        sheetFocus.requestFocus()
    }
    InterceptPlatformTextInput(textInput) {
        content(
            Modifier
                .onKeyEvent { event ->
                    val isBack = event.key == Key.Back || event.key == Key.Escape
                    if (isBack && event.type == KeyEventType.KeyDown) back()
                    isBack
                }.focusRequester(sheetFocus)
                .focusTarget(),
        )
    }
}

/** Counts the text input sessions open inside the sheet: one is open while a field is edited. */
@OptIn(ExperimentalComposeUiApi::class)
private class TextInputSessions : PlatformTextInputInterceptor {
    private var open by mutableIntStateOf(0)

    val active: Boolean get() = open > 0

    override suspend fun interceptStartInputMethod(
        request: PlatformTextInputMethodRequest,
        nextHandler: PlatformTextInputSession,
    ): Nothing {
        open++
        try {
            nextHandler.startInputMethod(request)
        } finally {
            open--
        }
    }
}

/**
 * The sheet as drawn, without its behaviour: the raised surface with rounded top corners and the
 * floating shadow, the [dragHandle], the title row with a close button when [onClose] is given, the
 * scrolling content and the [footer]. [BottomSheet] uses it; the catalogue draws it in place.
 */
@Composable
internal fun BottomSheetSurface(
    title: String?,
    onClose: (() -> Unit)?,
    modifier: Modifier = Modifier,
    fullHeight: Boolean = false,
    footer: (@Composable () -> Unit)? = null,
    scrollContent: Boolean = true,
    bottomInsets: WindowInsets = WindowInsets(0),
    dragHandle: @Composable () -> Unit = { GrabHandle() },
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(topStart = NhaRadius.xl, topEnd = NhaRadius.xl)
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .then(NhaTheme.shadows.lg.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .clip(shape)
                .background(colors.popover)
                .semantics { if (title != null) paneTitle = title }
                .windowInsetsPadding(bottomInsets)
                .padding(bottom = NhaSpacing.space6),
    ) {
        dragHandle()
        if (title != null || onClose != null) {
            BottomSheetTitleRow(title, onClose)
        }
        Column(
            modifier =
                Modifier
                    .weight(1f, fill = fullHeight)
                    .fillMaxWidth()
                    .then(if (scrollContent) Modifier.verticalScroll(rememberScrollState()) else Modifier),
            content = content,
        )
        if (footer != null) {
            val hairline = colors.borderSubtle
            Box(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .drawBehind {
                            drawLine(hairline, Offset(0f, 0f), Offset(size.width, 0f), NhaBorderWidth.borderWidth.toPx())
                        }.padding(start = NhaSpacing.space5, end = NhaSpacing.space5, top = NhaSpacing.space3),
            ) { footer() }
        }
    }
}

@Composable
private fun BottomSheetTitleRow(
    title: String?,
    onClose: (() -> Unit)?,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .padding(start = NhaSpacing.space5, end = NhaSpacing.space2, bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = title.orEmpty(),
            style = NhaTheme.typography.sectionTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.weight(1f).semantics { if (title != null) heading() },
        )
        if (onClose != null) {
            IconButton(
                icon = Res.drawable.ic_x,
                contentDescription = stringResource(Res.string.mobile_components_bottom_sheet_close),
                onClick = onClose,
            )
        }
    }
}

/** Where a [PersistentBottomSheet] rests, lowest first: it has no hidden stop. */
enum class SheetStop {
    Lowest,
    Middle,

    /** The whole space the sheet floats over. */
    Top,
}

/**
 * The state of a [PersistentBottomSheet], on Unstyled's drawer state: the stop it rests at, with the stops the screen
 * gives, [lowest] dp high and the middle one a [middle] share of the space the sheet floats over, and how high it is
 * now. Move it with [moveTo]; create it with [rememberPersistentSheetState].
 */
@Stable
class PersistentSheetState internal constructor(
    initialStop: SheetStop,
    val lowest: Dp,
    val middle: Float,
) {
    internal val drawerState =
        UnstyledDrawerState(
            initialValue = initialStop,
            snapPoints =
                DrawerSnapPoints {
                    SheetStop.Lowest at DrawerSnapPoint { _, _ -> lowest }
                    SheetStop.Middle at DrawerSnapPoint { viewport, _ -> viewport * middle }
                    SheetStop.Top at DrawerSnapPoint { viewport, _ -> viewport }
                },
        )

    /** Where the sheet rests now. */
    val currentStop: SheetStop get() = drawerState.currentValue

    /** Where the sheet is going, or [currentStop] when it is still. */
    val targetStop: SheetStop get() = drawerState.targetValue

    /** How much of the space it floats over the sheet covers now, following a drag; zero until it is laid out. */
    var height: Dp by mutableStateOf(0.dp)
        internal set

    /** Moves the sheet to [stop], without animating with reduced motion. */
    suspend fun moveTo(stop: SheetStop) {
        drawerState.animateTo(stop)
    }
}

/**
 * Remembers a [PersistentSheetState] at [initialStop], with the stops [lowest] dp high, a [middle] share of the space
 * and the whole of it. The stop it rests at is kept across rotation and while the screen is on the back stack.
 */
@Composable
fun rememberPersistentSheetState(
    lowest: Dp,
    middle: Float,
    initialStop: SheetStop = SheetStop.Lowest,
): PersistentSheetState {
    val state =
        rememberSaveable(
            lowest,
            middle,
            saver = Saver(save = { it.currentStop.name }, restore = { PersistentSheetState(SheetStop.valueOf(it), lowest, middle) }),
        ) { PersistentSheetState(initialStop, lowest, middle) }
    val reducedMotion = NhaTheme.reducedMotion
    SideEffect { state.drawerState.animationSpec = sheetMotion(reducedMotion, NhaDuration.durationSlow) }
    return state
}

/**
 * A sheet that floats over the screen and stays, on the same Unstyled Drawer as [BottomSheet] and its motion: no scrim,
 * never hidden, resting at the stops [state] gives. A drag on its handle or anything in it that doesn't scroll moves it,
 * as does a fling; a list in it scrolls only at [SheetStop.Top], as a drag on it moves the sheet at the other stops.
 * A tap on the handle goes up a stop, and from the top back to the lowest; Back goes to the lowest stop. It reports
 * how high it is in [PersistentSheetState.height], as a map uses it for its camera padding.
 *
 * Screen readers name the handle by the stop, with Expand and Collapse actions. Fill the space the sheet floats over
 * with [modifier]; the [content] is given the whole of it, so it fills the sheet at every stop with
 * `Modifier.weight`.
 */
@Composable
fun PersistentBottomSheet(
    state: PersistentSheetState,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    LaunchedEffect(state, density) {
        snapshotFlow { state.drawerState.offset }.collect { visible -> state.height = with(density) { visible.toDp() } }
    }
    // Registered before the content's own, so a card in the sheet closes on Back first.
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = state.currentStop != SheetStop.Lowest,
        onBackCompleted = { scope.launch { state.moveTo(SheetStop.Lowest) } },
    )
    UnstyledDrawer(
        state = state.drawerState,
        modifier = modifier,
        placement = DrawerPlacement.Bottom,
        presentation = DrawerPresentation.InPlace,
        dismissOnNavigateBack = false,
        dismissOnClickOutside = false,
    ) {
        Viewport<SheetStop>(modifier = Modifier.fillMaxSize(), windowInsets = WindowInsets(0)) {
            Panel(modifier = Modifier.fillMaxSize()) {
                val label =
                    stringResource(
                        when (state.currentStop) {
                            SheetStop.Lowest -> Res.string.mobile_components_bottom_sheet_handle_lowest
                            SheetStop.Middle -> Res.string.mobile_components_bottom_sheet_handle_middle
                            SheetStop.Top -> Res.string.mobile_components_bottom_sheet_handle_top
                        },
                    )
                BottomSheetSurface(
                    title = null,
                    onClose = null,
                    fullHeight = true,
                    scrollContent = false,
                    dragHandle = {
                        DragHandle(
                            modifier =
                                Modifier
                                    .fillMaxWidth()
                                    .tappable { scope.launch { state.moveTo(state.currentStop.oneUp()) } }
                                    .semantics { contentDescription = label },
                        ) { GrabHandle() }
                    },
                    content = content,
                )
            }
        }
    }
}

/** The stop a tap on the handle goes to: up one, and from the top back to the lowest. */
private fun SheetStop.oneUp(): SheetStop =
    when (this) {
        SheetStop.Lowest -> SheetStop.Middle
        SheetStop.Middle -> SheetStop.Top
        SheetStop.Top -> SheetStop.Lowest
    }

/** The grab handle's look: a short rounded bar in the control border colour, centred in a 24 dp row. */
@Composable
private fun GrabHandle() {
    Box(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space6), contentAlignment = Alignment.Center) {
        Box(
            modifier =
                Modifier
                    // 36 dp, the design's grab bar; no spacing token is 36.
                    .size(width = 36.dp, height = NhaSpacing.space1)
                    .background(NhaTheme.colors.input, RoundedCornerShape(NhaRadius.full)),
        )
    }
}

/** The Theme sheet as on the design's settings board, drawn in place over the scrim. */
@Composable
internal fun BottomSheetSamples() {
    val labels =
        mapOf(
            ThemeMode.Auto to stringResource(Res.string.mobile_catalogue_theme_auto),
            ThemeMode.Light to stringResource(Res.string.mobile_catalogue_theme_light),
            ThemeMode.Dark to stringResource(Res.string.mobile_catalogue_theme_dark),
        )
    val title = stringResource(Res.string.mobile_catalogue_theme_label)
    var mode by remember { mutableStateOf(ThemeMode.Auto) }
    Box(modifier = Modifier.fillMaxWidth().background(NhaTheme.colors.overlay).padding(top = NhaSpacing.space16)) {
        // A sheet is never taller than its window; this keeps the sample's scrolling content bounded.
        BottomSheetSurface(title = title, onClose = {}, modifier = Modifier.heightIn(max = 560.dp)) {
            RadioGroup(
                value = mode,
                onValueChange = { mode = it },
                options = ThemeMode.entries,
                optionLabel = { labels.getValue(it) },
                contentDescription = title,
                modifier = Modifier.padding(horizontal = NhaSpacing.space5),
            )
        }
    }
}

@Preview
@Composable
private fun BottomSheetPreview() {
    ComponentPreview { BottomSheetSamples() }
}
