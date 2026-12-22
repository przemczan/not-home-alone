package com.nothomealone.shell

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Modifier
import com.nothomealone.auth.SignedInMember
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColourOf

/**
 * What the shell gives every main screen not yet moved to the new design: the signed-in [member], and the [banners]
 * under its top bar, such as offline.
 */
data class ShellChrome(
    val member: SignedInMember,
    val banners: @Composable () -> Unit = {},
)

val LocalShellChrome = compositionLocalOf<ShellChrome> { error("A tab root's top bar is drawn inside the shell only") }

/** The top bar of a main screen not yet moved: the [title] and the screen's own [actions], with the shell's banners under it. */
@Composable
fun TabRootTopBar(
    title: String,
    modifier: Modifier = Modifier,
    actions: @Composable RowScope.() -> Unit = {},
) {
    val chrome = LocalShellChrome.current
    Column(modifier = modifier.fillMaxWidth()) {
        TopBar(title = title, actions = actions, modifier = Modifier.fillMaxWidth())
        chrome.banners()
    }
}

/** The member colour [name] stands for in the theme, such as `teal` or a picked `#rrggbb`, by [memberColourOf]. */
@Composable
fun memberColor(name: String?): NhaMemberColor = memberColourOf(name, NhaTheme.colors)
