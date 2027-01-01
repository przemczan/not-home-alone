package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldDecorator
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.mobile_components_top_bar_back
import com.nothomealone.ui.theme.NhaColors
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** Where the page's fade behind the dock is fully the page's colour, from its top. */
private const val FADE_SOLID_FROM = 0.62f

/** How far the page fades out under the header over full-screen content. The header itself is on solid colour. */
private val HeaderFade = NhaSpacing.space4

/** The dot before a header's status line. The words always say what it means too. */
enum class StatusDot {
    /** Something is going on now: sharing, typing. */
    Live,

    /** Something is wrong or waiting: offline, couldn't load. */
    Warning,

    /** Something is new. */
    New,
}

/**
 * The one line under a screen's title that says what state it is in, with an optional [dot]. It starts in red with what
 * is [wrong], such as "Expired 1 Dec 2026", before the [text]. An [icon] before it says what the words are about, such as
 * the assistant that changed a note; that line may take two.
 */
data class ScreenStatus(
    val text: String,
    val dot: StatusDot? = null,
    val wrong: String? = null,
    val icon: DrawableResource? = null,
)

/**
 * Every screen (docs/mobile-app/ui-guidelines.md, section 1): a header with the [title]
 * and one [status] line, the content, and the [dock]. A pushed screen gives [onBack], which makes its title
 * smaller and shows Back before it. The header's [trailing] end can show how far the screen's content is, as a
 * [ProgressRing], or who is in it, as an [AvatarStack], but never an action. Active [filters], as a [ChipRow] of
 * [ActiveFilterChip]s, sit under the header, then the [dates] a calendar's list goes with ([DateGrid]), which stay
 * while it scrolls.
 *
 * What the member writes and names in the screen itself, such as a note, has a [titleField] in the title's place while
 * they do: a [ScreenTitleField].
 *
 * The [content] draws behind the dock: give a list the padding it is passed, so its end scrolls clear of the
 * dock and the next step. The padding doesn't change while a panel is open, so the list stays where it was.
 *
 * [fullScreen] content, such as a map, fills the screen behind the header and the dock, and its padding says what
 * both cover, the dock's [RestingPanel] included.
 * A picture that fills the screen is a [PictureLayout] instead.
 *
 * While the dock's panel is open, a scrim covers the header and the content, a tap on it closes the panel, and
 * screen readers find only the dock.
 */
@Composable
fun ScreenLayout(
    title: String,
    dock: @Composable (DockState) -> Unit,
    modifier: Modifier = Modifier,
    status: ScreenStatus? = null,
    onBack: (() -> Unit)? = null,
    titleField: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    filters: (@Composable () -> Unit)? = null,
    dates: (@Composable () -> Unit)? = null,
    fullScreen: Boolean = false,
    content: @Composable (PaddingValues) -> Unit,
) {
    val colors = NhaTheme.colors
    val density = LocalDensity.current
    val state = remember { DockState() }
    val contentPadding = remember(state, density) { DockClearance(state, density) }
    val entrance = rememberLoadedEntrance()
    val loaded: @Composable () -> Unit = {
        CompositionLocalProvider(LocalLoadedEntrance provides entrance) { content(contentPadding) }
    }
    val hidden = if (state.panelShown) Modifier.clearAndSetSemantics {} else Modifier
    CompositionLocalProvider(LocalDesignSurface provides DesignSurface.Page) {
        Box(modifier = modifier.fillMaxSize().background(colors.page)) {
            if (fullScreen) Box(modifier = Modifier.fillMaxSize().then(hidden)) { loaded() }
            Column(modifier = (if (fullScreen) Modifier else Modifier.fillMaxSize()).then(hidden).windowInsetsPadding(SideInsets)) {
                Column(
                    modifier =
                        if (fullScreen) {
                            Modifier
                                .onSizeChanged { state.headerHeight = it.height }
                                .fadeBelowHeader(colors.page)
                                .padding(bottom = HeaderFade)
                        } else {
                            Modifier
                        },
                ) {
                    ScreenHeader(title = title, status = status, onBack = onBack, trailing = trailing, titleField = titleField)
                    filters?.invoke()
                    dates?.invoke()
                }
                if (!fullScreen) Box(modifier = with(entrance) { Modifier.weight(1f).fillMaxWidth().fadesIn() }) { loaded() }
            }
            if (!fullScreen) Box(modifier = Modifier.fillMaxSize().fadeBehindDock(state, colors.page))
            if (state.panelShown) Scrim(state)
            Box(modifier = Modifier.align(Alignment.BottomCenter).belowStatusBar()) { dock(state) }
        }
    }
}

/** How high a dock with a panel may grow: up to a little under the status bar. */
@Composable
internal fun Modifier.belowStatusBar(): Modifier = windowInsetsPadding(WindowInsets.statusBars).padding(top = NhaSpacing.space2)

/** Clear of a cutout and of the navigation bar at the sides, in landscape. */
internal val SideInsets: WindowInsets
    @Composable get() = WindowInsets.navigationBars.union(WindowInsets.displayCutout).only(WindowInsetsSides.Horizontal)

/** The room a list leaves at its end for the dock, and full-screen content for the header too, read as it is laid out. */
private class DockClearance(
    private val state: DockState,
    private val density: Density,
) : PaddingValues {
    override fun calculateBottomPadding(): Dp = with(density) { state.restingHeight.toDp() } + NhaSpacing.space3

    override fun calculateTopPadding(): Dp = with(density) { state.headerHeight.toDp() }

    override fun calculateLeftPadding(layoutDirection: LayoutDirection): Dp = NhaSpacing.space0

    override fun calculateRightPadding(layoutDirection: LayoutDirection): Dp = NhaSpacing.space0
}

/**
 * Keeps the whole header readable over full-screen content, however many lines its status takes: who sees the member's
 * location must never have streets run through it. The content shows through only in the [HeaderFade] below.
 */
private fun Modifier.fadeBelowHeader(page: Color): Modifier =
    drawBehind {
        drawRect(
            Brush.verticalGradient(
                0f to page,
                1f to page.copy(alpha = 0f),
                startY = size.height - HeaderFade.toPx(),
                endY = size.height,
            ),
        )
    }

/** Fades the list into the page behind the dock, so rows don't show around it. */
private fun Modifier.fadeBehindDock(
    state: DockState,
    page: Color,
): Modifier =
    drawBehind {
        val height = state.dockHeight + NhaSpacing.space6.toPx()
        val top = size.height - height
        drawRect(
            brush =
                Brush.verticalGradient(
                    0f to page.copy(alpha = 0f),
                    FADE_SOLID_FROM to page,
                    startY = top,
                    endY = size.height,
                ),
            topLeft = Offset(0f, top),
            size = Size(size.width, height),
        )
    }

/** Darkens the page as the panel opens; a tap closes the panel. The dock's cross does it for screen readers. */
@Composable
internal fun Scrim(state: DockState) {
    val overlay = NhaTheme.colors.overlay
    Box(
        modifier =
            Modifier
                .fillMaxSize()
                .drawBehind { drawRect(overlay, alpha = state.openShare) }
                .pointerInput(state) { detectTapGestures { state.close() } },
    )
}

@Composable
internal fun ScreenHeader(
    title: String,
    status: ScreenStatus?,
    onBack: (() -> Unit)?,
    trailing: (@Composable () -> Unit)?,
    titleField: (@Composable () -> Unit)? = null,
) {
    val pushed = onBack != null
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.statusBars)
                .then(
                    if (pushed) {
                        Modifier
                            .heightIn(min = NhaSpacing.space16)
                            .padding(
                                start = NhaSpacing.space2,
                                end = NhaSpacing.space5,
                                top = NhaSpacing.space2,
                                bottom = NhaSpacing.space2,
                            )
                    } else {
                        Modifier.padding(
                            start = NhaSpacing.space5,
                            end = NhaSpacing.space5,
                            top = NhaSpacing.space5,
                            bottom = NhaSpacing.space3,
                        )
                    },
                ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) BackButton(onBack)
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    // Under Back, the title starts where the rows' text does: 78 dp from the side.
                    .padding(start = if (pushed) NhaSpacing.space6 - NhaSpacing.space0Point5 else NhaSpacing.space0),
        ) {
            if (titleField != null) {
                titleField()
            } else {
                Text(
                    text = title,
                    style = if (pushed) DesignLook.panelTitle else DesignLook.screenTitle,
                    color = NhaTheme.colors.foreground,
                    // A main screen's title shows in full nowhere else, and Today's greeting ends with the name. Large text
                    // would cut even a short title.
                    maxLines = if (pushed && !largeText) 1 else 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.semantics { heading() },
                )
            }
            if (status != null) StatusLine(status, small = pushed)
        }
        if (trailing != null) Box(modifier = Modifier.padding(start = NhaSpacing.space3)) { trailing() }
    }
}

/**
 * The title of a pushed screen while the member names what they write there, on one line that scrolls sideways, with
 * [placeholder] while it is empty. The keyboard's Next goes on to the text.
 */
@Composable
fun ScreenTitleField(
    state: TextFieldState,
    placeholder: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    maxLength: Int? = null,
) {
    val style = DesignLook.panelTitle
    val colors = NhaTheme.colors
    BasicTextField(
        state = state,
        enabled = enabled,
        inputTransformation = maxLength?.let { InputTransformation.maxLength(it) },
        lineLimits = TextFieldLineLimits.SingleLine,
        textStyle = style.copy(color = colors.foreground),
        cursorBrush = SolidColor(colors.indicator),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
        modifier = modifier.fillMaxWidth().semantics { contentDescription = placeholder },
        decorator =
            TextFieldDecorator { field ->
                Box {
                    if (state.text.isEmpty()) {
                        Text(
                            text = placeholder,
                            style = style,
                            color = colors.subtleForeground,
                            modifier = Modifier.clearAndSetSemantics {},
                        )
                    }
                    field()
                }
            },
    )
}

@Composable
private fun StatusLine(
    status: ScreenStatus,
    small: Boolean,
) {
    val colors = NhaTheme.colors
    val style = if (small) NhaTheme.typography.bodySm else DesignLook.status
    Row(
        modifier = Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
    ) {
        if (status.dot != null) {
            FirstLineMark(style) {
                Box(modifier = Modifier.size(NhaSpacing.space2).background(status.dot.color(colors), CircleShape))
            }
        }
        if (status.icon != null) {
            FirstLineMark(style) {
                Icon(icon = status.icon, contentDescription = null, size = NhaSpacing.space4, tint = colors.mutedForeground)
            }
        }
        Text(
            text =
                buildAnnotatedString {
                    status.wrong?.let { wrong ->
                        withStyle(SpanStyle(color = colors.destructiveText)) { append(wrong) }
                        append(" · ")
                    }
                    append(status.text)
                },
            style = style,
            color = colors.mutedForeground,
            maxLines = if (largeText || status.icon != null) 2 else 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

private fun StatusDot.color(colors: NhaColors): Color =
    when (this) {
        StatusDot.Live -> colors.success
        StatusDot.Warning -> colors.warning
        StatusDot.New -> colors.indicator
    }

@Composable
private fun BackButton(onClick: () -> Unit) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(NhaSpacing.space0),
        modifier =
            Modifier
                .size(NhaSpacing.controlLg)
                .nhaFocusRing(interactionSource, CircleShape)
                .clip(CircleShape)
                .background(if (pressed) DesignLook.fill else Color.Transparent),
    ) {
        Icon(
            icon = Res.drawable.ic_arrow_left,
            contentDescription = stringResource(Res.string.mobile_components_top_bar_back),
            tint = NhaTheme.colors.foreground,
        )
    }
}
