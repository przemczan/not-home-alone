package com.nothomealone.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_app_name
import com.nothomealone.resources.mobile_catalogue_open
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.stringResource

/** The first screen's route. */
@Serializable
data object Home

/**
 * A placeholder until the first module's screens arrive. [onOpenComponentCatalogue] is set in the
 * debug build only.
 */
@Composable
fun HomeScreen(onOpenComponentCatalogue: (() -> Unit)? = null) {
    Column(
        modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background).safeDrawingPadding(),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(text = stringResource(Res.string.common_app_name), style = NhaTheme.typography.pageTitle)
        if (onOpenComponentCatalogue != null) {
            Button(
                text = stringResource(Res.string.mobile_catalogue_open),
                onClick = onOpenComponentCatalogue,
                variant = ButtonVariant.Secondary,
            )
        }
    }
}
