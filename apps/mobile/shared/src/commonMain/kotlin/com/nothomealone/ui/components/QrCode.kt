package com.nothomealone.ui.components

import androidx.compose.foundation.Image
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
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import io.github.alexzhirkevich.qrose.rememberQrCodePainter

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

/** A [QrCode] drawn on the phone from the [text] it holds, such as an address, so nothing is asked for it. */
@Composable
fun DrawnQrCode(
    text: String,
    contentDescription: String,
    modifier: Modifier = Modifier,
) = QrCodeTile(modifier, size = DrawnQrCodeSize) {
    Image(
        painter = rememberQrCodePainter(text),
        contentDescription = contentDescription,
        // With the tile's own padding, the four modules of white every code needs around it.
        modifier = Modifier.fillMaxSize().padding(NhaSpacing.space3),
    )
}

/** The white tile of a [QrCode] around its [code], [size] wide and high. */
@Composable
internal fun QrCodeTile(
    modifier: Modifier = Modifier,
    size: Dp = QrCodeSize,
    code: @Composable () -> Unit,
) {
    Box(modifier = modifier.fillMaxWidth().padding(vertical = NhaSpacing.space2), contentAlignment = Alignment.Center) {
        Box(
            modifier =
                Modifier
                    .size(size)
                    .background(Color.White, RoundedCornerShape(NhaRadius.xl))
                    .padding(NhaSpacing.space3),
        ) { code() }
    }
}

/** Large enough to scan from another phone's distance. */
private val QrCodeSize = 176.dp

/** Larger than [QrCodeSize], as a long address makes a dense code. */
private val DrawnQrCodeSize = 224.dp
