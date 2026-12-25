package com.nothomealone.ui.components

import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runComposeUiTest
import com.google.zxing.BinaryBitmap
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class QrCodeTest {
    @Test
    fun aDrawnCodeReadsBackAsItsTextInTheDarkTheme() =
        runComposeUiTest {
            val address = "https://github.com/przemczan/not-home-alone/releases/download/web-1.30.0_mobile-0.11.0/nothomealone-0.11.0.apk"
            setContent {
                NhaTheme(ThemeMode.Dark) {
                    DrawnQrCode(address, contentDescription = "Code")
                }
            }

            val pixels = onRoot().captureToImage().toPixelMap()
            val source = RGBLuminanceSource(pixels.width, pixels.height, pixels.buffer)

            assertEquals(address, QRCodeReader().decode(BinaryBitmap(HybridBinarizer(source))).text)
        }
}
