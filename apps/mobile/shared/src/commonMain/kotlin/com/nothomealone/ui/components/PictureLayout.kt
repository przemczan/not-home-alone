package com.nothomealone.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode

/** How dark the shade behind the header is at the screen's top, so its words read over a light picture. */
private const val HEADER_SHADE = 0.7f

/**
 * The [ScreenLayout] of a [picture] that fills the screen on black, in light and dark (docs/mobile-app/ui-guidelines.md,
 * section 5): the header with Back, the [title] and the [status], and the [dock], both in the dark theme over it.
 * They fade away while not [partsShown], which the caller changes on a tap on the picture. [stageAlpha] lets the
 * black fade as the picture is dragged away, over the screen beneath.
 */
@Composable
fun PictureLayout(
    title: String,
    status: ScreenStatus,
    onBack: () -> Unit,
    dock: @Composable (DockState) -> Unit,
    modifier: Modifier = Modifier,
    partsShown: Boolean = true,
    stageAlpha: () -> Float = { 1f },
    picture: @Composable () -> Unit,
) {
    val state = remember { DockState() }
    val reducedMotion = NhaTheme.reducedMotion
    val enter = if (reducedMotion) EnterTransition.None else fadeIn(tween(NhaDuration.durationFast, easing = NhaEasing.easeOut))
    val exit = if (reducedMotion) ExitTransition.None else fadeOut(tween(NhaDuration.durationFast, easing = NhaEasing.easeOut))
    NhaTheme(mode = ThemeMode.Dark) {
        val stage = NhaTheme.colors.stage
        CompositionLocalProvider(LocalDesignSurface provides DesignSurface.Page) {
            Box(
                modifier =
                    modifier
                        .fillMaxSize()
                        .drawBehind { drawRect(stage, alpha = stageAlpha()) }
                        // Touches mustn't reach the screen beneath.
                        .pointerInput(Unit) {},
            ) {
                val covered = if (state.panelShown) Modifier.clearAndSetSemantics {} else Modifier
                Box(modifier = Modifier.fillMaxSize().then(covered)) { picture() }
                AnimatedVisibility(visible = partsShown, enter = enter, exit = exit, modifier = Modifier.align(Alignment.TopCenter)) {
                    Box(
                        modifier =
                            Modifier
                                .then(covered)
                                .background(Brush.verticalGradient(listOf(stage.copy(alpha = HEADER_SHADE), stage.copy(alpha = 0f))))
                                .windowInsetsPadding(SideInsets),
                    ) { ScreenHeader(title = title, status = status, onBack = onBack, trailing = null) }
                }
                if (state.panelShown) Scrim(state)
                AnimatedVisibility(
                    visible = partsShown,
                    enter = enter,
                    exit = exit,
                    modifier = Modifier.align(Alignment.BottomCenter).belowStatusBar(),
                ) { dock(state) }
            }
        }
    }
}
