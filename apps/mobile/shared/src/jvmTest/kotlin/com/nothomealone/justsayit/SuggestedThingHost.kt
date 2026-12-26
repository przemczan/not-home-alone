package com.nothomealone.justsayit

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.composeunstyled.Text
import com.nothomealone.modules.SuggestedLook
import com.nothomealone.modules.SuggestedThing
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.theme.NhaTheme

/** One suggestion of a module's slot without Today around it: its [look] as last drawn, and the panel [open] says. */
internal class SuggestedThingHost(
    val thing: SuggestedThing,
) {
    enum class Panel { Change, Choose }

    var open: Panel? by mutableStateOf(null)
    var look: SuggestedLook? = null
        private set

    @Composable
    fun Content() =
        NhaTheme {
            look = thing.look()
            val panel = open?.let { thing.panel(choosing = it == Panel.Choose, onClose = { open = null }) }
            ScreenLayout(title = "Today", dock = { dock -> Dock(state = dock, panel = panel) { Text("Row") } }) {}
        }
}
