package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicSecureTextField
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldDecorator
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.then
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_password_reveal_hide
import com.nothomealone.resources.common_password_reveal_show
import com.nothomealone.resources.ic_eye
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** What is typed in a [LineField]: it decides the keyboard and what password managers and autofill offer. */
enum class LineFieldKind(
    internal val keyboard: KeyboardType,
    internal val capitalization: KeyboardCapitalization = KeyboardCapitalization.None,
    internal val content: ContentType? = null,
) {
    /** A name or a few words. */
    Words(KeyboardType.Text, KeyboardCapitalization.Sentences),

    /** A person's own name, each part with a capital letter. */
    Name(KeyboardType.Text, KeyboardCapitalization.Words, ContentType.PersonFullName),
    Email(KeyboardType.Email, content = ContentType.EmailAddress),
    WebAddress(KeyboardType.Uri),

    /** A web address that is a secret, such as an iCal link: the keyboard learns nothing from it. */
    SecretAddress(KeyboardType.Uri),

    /** Letters and digits that aren't words, such as a colour's code. */
    Code(KeyboardType.Ascii),

    /** The digits an authenticator app shows. */
    OneTimeCode(KeyboardType.Number, content = ContentType.SmsOtpCode),
    CurrentPassword(KeyboardType.Password, content = ContentType.Password),
    NewPassword(KeyboardType.Password, content = ContentType.NewPassword),
    ;

    internal val secret: Boolean get() = this == CurrentPassword || this == NewPassword
}

/**
 * One line to type, on the page or in the dock's panel, such as a server's address or a password, which has an eye that
 * shows it. It is grey, in a clear outline while typed in, and in a red one with the [error] under it when something is
 * wrong. The [label] is what screen readers call it. The keyboard's Done calls [onDone], as the wide button does. A field
 * the member just asked for takes the focus as it opens ([focusOnOpen]).
 */
@Composable
fun LineField(
    state: TextFieldState,
    label: String,
    modifier: Modifier = Modifier,
    kind: LineFieldKind = LineFieldKind.Words,
    placeholder: String = "",
    icon: DrawableResource? = null,
    error: String? = null,
    maxLength: Int? = null,
    enabled: Boolean = true,
    focusOnOpen: Boolean = false,
    onDone: (() -> Unit)? = null,
) {
    val colors = NhaTheme.colors
    val focus = remember { FocusRequester() }
    if (focusOnOpen) LaunchedEffect(focus) { focus.requestFocus() }
    val interactionSource = remember { MutableInteractionSource() }
    var revealed by remember { mutableStateOf(false) }
    val style = NhaTheme.typography.body.copy(color = colors.foreground)
    val cursor = SolidColor(colors.indicator)
    val limit = maxLength?.let { InputTransformation.maxLength(it) }
    val input = if (kind == LineFieldKind.OneTimeCode) KeepDigits.then(limit ?: InputTransformation) else limit
    val keyboard =
        KeyboardOptions(
            capitalization = kind.capitalization,
            autoCorrectEnabled = kind == LineFieldKind.Words,
            keyboardType = kind.keyboard,
            imeAction = if (onDone == null) ImeAction.Unspecified else ImeAction.Done,
        )
    val onKeyboardAction = onDone?.let { done -> KeyboardActionHandler { done() } }
    val field =
        Modifier
            .focusRequester(focus)
            .fillMaxWidth()
            .semantics {
                contentDescription = label
                kind.content?.let { contentType = it }
                if (error != null) error(error)
            }
    val frame =
        TextFieldDecorator { inner ->
            LineFieldFrame(
                icon = icon,
                placeholder = placeholder.takeIf { state.text.isEmpty() },
                error = error != null,
                interactionSource = interactionSource,
                reveal = if (kind.secret) ({ RevealButton(revealed, enabled) { revealed = !revealed } }) else null,
                inner = inner,
            )
        }
    Column(modifier = modifier.fillMaxWidth()) {
        Box(
            modifier =
                Modifier
                    .padding(start = DesignLook.sidePadding, end = DesignLook.sidePadding, bottom = NhaSpacing.space2)
                    .then(if (enabled) Modifier else Modifier.alpha(DisabledAlpha)),
        ) {
            if (kind.secret) {
                BasicSecureTextField(
                    state = state,
                    modifier = field,
                    enabled = enabled,
                    inputTransformation = input,
                    textStyle = style,
                    keyboardOptions = keyboard,
                    onKeyboardAction = onKeyboardAction,
                    interactionSource = interactionSource,
                    cursorBrush = cursor,
                    decorator = frame,
                    textObfuscationMode = if (revealed) TextObfuscationMode.Visible else TextObfuscationMode.RevealLastTyped,
                )
            } else {
                PlainTyping(unlearned = kind == LineFieldKind.SecretAddress) {
                    BasicTextField(
                        state = state,
                        modifier = field,
                        enabled = enabled,
                        inputTransformation = input,
                        textStyle = style,
                        keyboardOptions = keyboard,
                        onKeyboardAction = onKeyboardAction,
                        lineLimits = TextFieldLineLimits.SingleLine,
                        interactionSource = interactionSource,
                        cursorBrush = cursor,
                        decorator = frame,
                    )
                }
            }
        }
        if (error != null) PanelError(error)
    }
}

/** Drops what isn't a digit before the length is counted, so a code pasted as `123 456` fits. */
private val KeepDigits =
    InputTransformation {
        val digits = asCharSequence().filter { it in '0'..'9' }
        if (digits.length != length) replace(0, length, digits)
    }

/** [field] as it is, or on a keyboard that learns nothing. */
@Composable
private fun PlainTyping(
    unlearned: Boolean,
    field: @Composable () -> Unit,
) = if (unlearned) UnlearnedTyping(field) else field()

/** The field's grey pill around what is typed ([inner]), with its [icon] before it and the eye of a password after it. */
@Composable
private fun LineFieldFrame(
    icon: DrawableResource?,
    placeholder: String?,
    error: Boolean,
    interactionSource: MutableInteractionSource,
    reveal: (@Composable () -> Unit)?,
    inner: @Composable () -> Unit,
) {
    val colors = NhaTheme.colors
    val focused by interactionSource.collectIsFocusedAsState()
    val outline = if (error) Modifier.border(NhaSpacing.space0Point5, colors.destructive, ControlShape) else Modifier
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .then(
                    if (error) {
                        Modifier.heightIn(min = NhaSpacing.controlLg).background(DesignLook.fill, ControlShape)
                    } else {
                        Modifier.dockField(focused)
                    },
                ).then(outline)
                .padding(if (reveal != null) PaddingValues(start = NhaSpacing.space4Point5) else DockFieldPadding),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = colors.foreground)
        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (placeholder != null) {
                Text(
                    text = placeholder,
                    style = NhaTheme.typography.body,
                    color = colors.mutedForeground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            inner()
        }
        reveal?.invoke()
    }
}

@Composable
private fun RevealButton(
    revealed: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
) = IconButton(
    icon = if (revealed) Res.drawable.ic_eye_off else Res.drawable.ic_eye,
    contentDescription = stringResource(if (revealed) Res.string.common_password_reveal_hide else Res.string.common_password_reveal_show),
    onClick = onClick,
    enabled = enabled,
)
