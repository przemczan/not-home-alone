package com.nothomealone.home

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_app_name
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.stringResource

/** The first screen's route. */
@Serializable
data object Home

/** A placeholder until the theme and the first module's screens arrive. */
@Composable
fun HomeScreen() {
    Box(modifier = Modifier.fillMaxSize().safeDrawingPadding(), contentAlignment = Alignment.Center) {
        BasicText(text = stringResource(Res.string.common_app_name))
    }
}
