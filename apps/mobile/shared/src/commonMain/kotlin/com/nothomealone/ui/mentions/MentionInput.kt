package com.nothomealone.ui.mentions

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.applock.HideWindowUnderAppLock
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_mentions_list_label
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.DesignSurface
import com.nothomealone.ui.components.DisabledAlpha
import com.nothomealone.ui.components.DockFieldPadding
import com.nothomealone.ui.components.DockHint
import com.nothomealone.ui.components.LocalDesignSurface
import com.nothomealone.ui.components.dockField
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/** The test tag of [MentionInput]'s list of members. */
const val MENTION_LIST_TAG = "mention-list"

/** The test tag of the row of [memberId] in [MentionInput]'s list of members. */
fun mentionRowTag(memberId: String): String = "mention-row-$memberId"

/** The most lines the field grows to before it scrolls, as the web's 160 px box. */
private const val MAX_LINES = 6

/**
 * The composer's text field over a [MentionValue]: the text as shown, each mention `@Name`
 * drawn as in the bubbles, as one piece that Backspace removes whole ([MentionValue.edited]).
 *
 * Typing `@` at a word's start opens the members just above the field: those of [candidates] with a word of
 * their name starting with what follows the `@` ([mentionMatches]), the first highlighted. A tap on one, or
 * Enter or Tab on the highlighted one (Up and Down move it), puts the mention in place of the `@` typed
 * ([MentionValue.withMention]). The list closes on a space after a word that matches nobody, and on Back.
 * Screen readers hear it as the "Members" pane.
 *
 * The caller holds the value; the field keeps only where the cursor is, and puts it at the end when the
 * value changes from outside, as a message given back to edit.
 */
@Composable
fun MentionInput(
    value: MentionValue,
    onValueChange: (MentionValue) -> Unit,
    candidates: List<Member>,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    contentDescription: String? = null,
    enabled: Boolean = true,
) {
    var field by remember { mutableStateOf(TextFieldValue(value.text, TextRange(value.text.length))) }
    val shown = if (field.text == value.text) field else TextFieldValue(value.text, TextRange(value.text.length))
    val query = if (shown.selection.collapsed) value.mentionQueryAt(shown.selection.start) else null
    // Where the `@` was whose list Back closed: it stays closed until another `@` is typed.
    var dismissedAt by remember { mutableStateOf<Int?>(null) }
    val matches =
        if (query == null || query.start == dismissedAt || !enabled) {
            emptyList()
        } else {
            candidates.filter { mentionMatches(it.displayName, query.text) }
        }
    var highlighted by remember(matches) { mutableIntStateOf(0) }

    fun change(next: TextFieldValue) {
        val edited = value.edited(next.text)
        // A deletion into a mention took the whole of it: the cursor goes where it was.
        field =
            if (edited.text == next.text) next else TextFieldValue(edited.text, TextRange(edited.text.commonPrefixWith(next.text).length))
        if (edited.mentionQueryAt(field.selection.start) == null) dismissedAt = null
        if (edited != value) onValueChange(edited)
    }

    fun pick(member: Member) {
        val typed = query ?: return
        val (next, cursor) = value.withMention(typed, member.id, member.displayName)
        field = TextFieldValue(next.text, TextRange(cursor))
        onValueChange(next)
    }

    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = matches.isNotEmpty(),
        onBackCompleted = { dismissedAt = query?.start },
    )
    var width by remember { mutableIntStateOf(0) }
    Box(modifier = modifier.onSizeChanged { width = it.width }) {
        MentionField(
            value = shown,
            mentionValue = value,
            onValueChange = ::change,
            placeholder = placeholder,
            contentDescription = contentDescription,
            enabled = enabled,
            modifier =
                Modifier.onPreviewKeyEvent { event ->
                    if (matches.isEmpty() || event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                    when (event.key) {
                        Key.DirectionDown -> highlighted = (highlighted + 1) % matches.size
                        Key.DirectionUp -> highlighted = (highlighted - 1 + matches.size) % matches.size
                        Key.Enter, Key.Tab -> pick(matches[highlighted.coerceAtMost(matches.lastIndex)])
                        else -> return@onPreviewKeyEvent false
                    }
                    true
                },
        )
        if (matches.isNotEmpty() && query != null) {
            MentionList(matches = matches, query = query, highlighted = highlighted, widthPx = width, onPick = ::pick)
        }
    }
}

/** The field itself, mentions styled by [mentionStyles]: a [dockField] in the dock, else the design's round composer box. */
@Composable
private fun MentionField(
    value: TextFieldValue,
    mentionValue: MentionValue,
    onValueChange: (TextFieldValue) -> Unit,
    placeholder: String?,
    contentDescription: String?,
    enabled: Boolean,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val typography = NhaTheme.typography
    val interactionSource = remember { MutableInteractionSource() }
    val focused by interactionSource.collectIsFocusedAsState()
    val inDock = LocalDesignSurface.current == DesignSurface.Dock
    val shape = RoundedCornerShape(NhaRadius.xl)
    val look =
        if (inDock) {
            Modifier.dockField(focused)
        } else {
            Modifier
                .heightIn(min = NhaSpacing.controlLg)
                .background(if (enabled) colors.card else colors.muted, shape)
                .border(NhaBorderWidth.borderWidth, colors.input, shape)
        }
    val padding =
        if (inDock) {
            DockFieldPadding
        } else {
            PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2Point5 + NhaSpacing.spacePx)
        }
    val mentionStyle = SpanStyle(fontWeight = NhaFontWeight.weightSemibold)
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        enabled = enabled,
        textStyle = typography.body.copy(color = colors.foreground),
        cursorBrush = SolidColor(colors.indicator),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        maxLines = MAX_LINES,
        interactionSource = interactionSource,
        visualTransformation = mentionStyles(mentionValue, mentionStyle),
        modifier =
            modifier
                .fillMaxWidth()
                .semantics { if (contentDescription != null) this.contentDescription = contentDescription }
                .then(if (enabled) Modifier else Modifier.alpha(DisabledAlpha))
                .then(look),
        decorationBox = { inner ->
            Box(
                modifier = Modifier.padding(padding),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (value.text.isEmpty() && placeholder != null) {
                    if (inDock) {
                        DockHint(placeholder)
                    } else {
                        Text(
                            text = placeholder,
                            style = typography.body,
                            color = colors.subtleForeground,
                            maxLines = if (largeText) 2 else 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                inner()
            }
        },
    )
}

/**
 * Draws each mention of [value] in [style] over the text as typed; the text itself is unchanged, so the
 * offsets map one to one. Mentions that no longer fit the text, for a frame while it changes, are skipped.
 */
private fun mentionStyles(
    value: MentionValue,
    style: SpanStyle,
): VisualTransformation =
    VisualTransformation { text ->
        val styled =
            AnnotatedString.Builder(text).apply {
                value.mentions.filter { it.end <= text.length }.forEach { addStyle(style, it.start, it.end) }
            }
        TransformedText(styled.toAnnotatedString(), OffsetMapping.Identity)
    }

/** The members that match, in a raised panel just above the field and as wide as it, keeping its focus. */
@Composable
private fun MentionList(
    matches: List<Member>,
    query: MentionQuery,
    highlighted: Int,
    widthPx: Int,
    onPick: (Member) -> Unit,
) {
    val label = stringResource(Res.string.chat_mentions_list_label)
    val shape = RoundedCornerShape(NhaRadius.lg)
    val width = with(LocalDensity.current) { widthPx.toDp() }
    Popup(popupPositionProvider = AboveAnchor, properties = PopupProperties(focusable = false)) {
        HideWindowUnderAppLock()
        Column(
            modifier =
                Modifier
                    .width(width)
                    .padding(bottom = NhaSpacing.space2)
                    .then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                    .background(NhaTheme.colors.popover, shape)
                    .heightIn(max = MENTION_LIST_MAX_HEIGHT)
                    .verticalScroll(rememberScrollState())
                    .padding(vertical = NhaSpacing.space1Point5)
                    .testTag(MENTION_LIST_TAG)
                    .semantics {
                        paneTitle = label
                        contentDescription = label
                    },
        ) {
            matches.forEachIndexed { index, member ->
                MentionRow(member = member, typed = query.text, highlighted = index == highlighted, onClick = { onPick(member) })
            }
        }
    }
}

/** About five rows; more scroll. */
private val MENTION_LIST_MAX_HEIGHT = 280.dp

/** Puts the popup's bottom on its anchor's top, at the anchor's start. */
private object AboveAnchor : PopupPositionProvider {
    override fun calculatePosition(
        anchorBounds: IntRect,
        windowSize: IntSize,
        layoutDirection: LayoutDirection,
        popupContentSize: IntSize,
    ): IntOffset = IntOffset(anchorBounds.left, anchorBounds.top - popupContentSize.height)
}

/** A member's row: their avatar and name, the letters typed in bold; the highlighted one shaded. */
@Composable
private fun MentionRow(
    member: Member,
    typed: String,
    highlighted: Boolean,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space1),
        modifier =
            Modifier
                .fillMaxWidth()
                // Tapping it must leave the focus, and the keyboard, in the field.
                .focusProperties { canFocus = false }
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(
                    when {
                        pressed -> colors.accentPressed
                        highlighted -> colors.rowSelected
                        else -> Color.Transparent
                    },
                ).semantics { selected = highlighted }
                .testTag(mentionRowTag(member.id)),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.CenterVertically) {
            Avatar(
                name = member.displayName,
                color = memberColor(member.colour),
                size = AvatarSize.Sm,
                photoUrl = member.avatarUrl,
                modifier = Modifier.clearAndSetSemantics {},
            )
            Text(text = typedInBold(member.displayName, typed), style = NhaTheme.typography.body, color = colors.foreground)
        }
    }
}

/** [name] with the start of its first word that [typed] begins in bold, as the design's "**To**mek". */
private fun typedInBold(
    name: String,
    typed: String,
): AnnotatedString {
    if (typed.isEmpty()) return AnnotatedString(name)
    val start =
        Regex("[^ -]+")
            .findAll(name)
            .firstOrNull { it.value.startsWith(typed, ignoreCase = true) }
            ?.range
            ?.first
            ?: return AnnotatedString(name)
    return buildAnnotatedString {
        append(name.substring(0, start))
        withStyle(SpanStyle(fontWeight = NhaFontWeight.weightSemibold)) { append(name.substring(start, start + typed.length)) }
        append(name.substring(start + typed.length))
    }
}
