package com.nothomealone.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_app_name
import com.nothomealone.resources.logo_full_dark
import com.nothomealone.resources.logo_full_light
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.painterResource
import org.jetbrains.compose.resources.stringResource

/** The design's sign-in and version screens leave this much room above the logo. */
private val LogoTop = NhaSpacing.space18 + NhaSpacing.space1

/**
 * The frame of the screens with no bars (design 1.1 to 1.6, 12.1, 12.2): edge to edge on the background,
 * the full logo high up, the [content] below it scrolling when it doesn't fit, and the [actions] pinned
 * at the bottom, above the keyboard when it is up.
 */
@Composable
internal fun LogoScreen(
    modifier: Modifier = Modifier,
    actions: (@Composable ColumnScope.() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background).safeDrawingPadding()) {
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = LogoTop, bottom = NhaSpacing.space4),
        ) {
            Logo()
            content()
        }
        if (actions != null) {
            Column(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space2, bottom = NhaSpacing.space4),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                content = actions,
            )
        }
    }
}

/** The full logo, 40 dp high, in the colours that read on the theme's background; About shows it too. */
@Composable
internal fun Logo() {
    val dark = NhaTheme.colors.background.luminance() < HALF
    val painter = painterResource(if (dark) Res.drawable.logo_full_dark else Res.drawable.logo_full_light)
    val size = painter.intrinsicSize
    Image(
        painter = painter,
        contentDescription = stringResource(Res.string.common_app_name),
        modifier = Modifier.height(NhaSpacing.space10).aspectRatio(size.width / size.height),
    )
}

private const val HALF = 0.5f
