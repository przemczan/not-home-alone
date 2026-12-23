package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing

/** A QR code for another phone to scan, from the [image]'s address: dark on white in either theme, so any camera reads it. */
@Composable
fun QrCode(
    image: String,
    contentDescription: String,
    modifier: Modifier = Modifier,
) = QrCodeTile(modifier) {
    AsyncImage(
        model = image,
        contentDescription = contentDescription,
        contentScale = ContentScale.Fit,
        modifier = Modifier.fillMaxSize(),
    )
}

/** The white tile of a [QrCode] around its [code]. */
@Composable
internal fun QrCodeTile(
    modifier: Modifier = Modifier,
    code: @Composable () -> Unit,
) {
    Box(modifier = modifier.fillMaxWidth().padding(vertical = NhaSpacing.space2), contentAlignment = Alignment.Center) {
        Box(
            modifier =
                Modifier
                    .size(QrCodeSize)
                    .background(Color.White, RoundedCornerShape(NhaRadius.xl))
                    .padding(NhaSpacing.space3),
        ) { code() }
    }
}

/** Large enough to scan from another phone's distance. */
private val QrCodeSize = 176.dp
