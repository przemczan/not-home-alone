package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.sensitivePlainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_copy
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** Text to copy or type elsewhere exactly as it is, such as a link or a key, on a grey box; it can be selected. */
@Composable
fun CodeBox(
    text: String,
    modifier: Modifier = Modifier,
) {
    SelectionContainer(modifier = Modifier.codeBox()) { CodeText(text, modifier.fillMaxWidth()) }
}

/** Several short [codes], such as recovery codes, in two columns, or one at large text. Screen readers call them [label]. */
@Composable
fun CodeBox(
    codes: List<String>,
    label: String,
    modifier: Modifier = Modifier,
) {
    val columns = if (largeText) 1 else CODE_COLUMNS
    SelectionContainer(modifier = modifier.codeBox().semantics { contentDescription = label }) {
        Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
            codes.chunked(columns).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space5)) {
                    row.forEach { CodeText(it, Modifier.weight(1f)) }
                    // A last code alone keeps its column.
                    if (row.size < columns) Spacer(modifier = Modifier.weight((columns - row.size).toFloat()))
                }
            }
        }
    }
}

@Composable
private fun CodeText(
    text: String,
    modifier: Modifier,
) = Text(text = text, style = NhaTheme.typography.mono, color = NhaTheme.colors.foreground, modifier = modifier)

@Composable
private fun Modifier.codeBox(): Modifier =
    padding(start = DesignLook.sidePadding, end = DesignLook.sidePadding, bottom = NhaSpacing.space2)
        .fillMaxWidth()
        .background(DesignLook.fill, RoundedCornerShape(NhaRadius.lg))
        .padding(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space3)

/**
 * Copies [copies], usually what a [CodeBox] over it shows. Once copied it says [copied], unless Android does so itself, and
 * [failed] under it when it couldn't be. A [secret], such as a recovery code, is kept out of the clipboard's preview.
 */
@Composable
fun CopyRow(
    text: String,
    copies: String,
    copied: String,
    failed: String,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    secret: Boolean = false,
) {
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    var done by remember(copies) { mutableStateOf<Boolean?>(null) }
    val saysCopied = done == true && !systemConfirmsCopy
    OptionRow(
        text = if (saysCopied) copied else text,
        icon = if (saysCopied) Res.drawable.ic_check else Res.drawable.ic_copy,
        supporting = supporting,
        modifier = modifier,
        onClick = {
            scope.launch {
                done =
                    try {
                        clipboard.setClipEntry(if (secret) sensitivePlainTextClipEntry(copies) else plainTextClipEntry(copies))
                        true
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        false
                    }
            }
        },
    )
    if (done == false) PanelError(failed)
}

private const val CODE_COLUMNS = 2
