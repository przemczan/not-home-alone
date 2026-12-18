package com.nothomealone.settings.signinmethods.ui

import com.nothomealone.settings.signinmethods.data.PasskeyItem
import com.nothomealone.settings.signinmethods.data.TotpEnrolment
import java.util.Base64
import kotlin.time.Instant

/** Anna's sheets and dialogs on Sign-in methods, as the design draws them (13.2–13.13). */
object SignInMethodsOverlayStates {
    val enrolment =
        TotpEnrolment(
            enrolmentToken = "enrolment-1",
            qrCode = "data:image/svg+xml;base64," + Base64.getEncoder().encodeToString(qrSvg().toByteArray()),
            setupKey = "JBSWY3DPEHPK3PXP",
            otpauthUri = "otpauth://totp/NotHomeAlone:anna?secret=JBSWY3DPEHPK3PXP&issuer=NotHomeAlone",
            expiresAt = Instant.parse("2026-12-16T12:15:00Z"),
        )

    val addApp = SignInMethodsOverlay.AddAuthenticatorApp(enrolment, name = "Authenticator app", code = "4821")

    val expired = SignInMethodsOverlay.AddAuthenticatorApp(enrolment, name = "Authenticator app", expired = true)

    val codes =
        listOf(
            "7kq2m-p4xrt",
            "b3n8w-zt6hd",
            "q9vfe-2lmcs",
            "h6ypa-k7ruj",
            "m2dxg-ve5nq",
            "t8cwz-r3bfk",
            "e5jlr-y2pqa",
            "w4hsn-u9gdm",
            "z7tbk-c6xve",
            "p3rmy-j8nwl",
        )

    val pixel =
        PasskeyItem(
            id = "passkey-1",
            name = "Pixel 8",
            createdAt = Instant.parse("2026-12-12T09:00:00Z"),
            lastUsedAt = Instant.parse("2026-12-16T08:00:00Z"),
        )

    /** A QR code's look, as the design's boards draw one: the three finders and made-up cells. */
    private fun qrSvg(): String {
        val size = 25
        var seed = 7
        val cells = StringBuilder()

        fun finder(
            x: Int,
            y: Int,
        ) = "<rect x=\"$x\" y=\"$y\" width=\"7\" height=\"7\"/>" +
            "<rect x=\"${x + 1}\" y=\"${y + 1}\" width=\"5\" height=\"5\" fill=\"#fff\"/>" +
            "<rect x=\"${x + 2}\" y=\"${y + 2}\" width=\"3\" height=\"3\"/>"

        for (y in 0 until size) {
            for (x in 0 until size) {
                val inFinder = (x < 8 && y < 8) || (x > size - 9 && y < 8) || (x < 8 && y > size - 9)
                seed = (seed * 9301 + 49297) % 233280
                if (!inFinder && seed / 233280.0 < 0.48) cells.append("<rect x=\"$x\" y=\"$y\" width=\"1\" height=\"1\"/>")
            }
        }
        return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 $size $size\" fill=\"#0f0f0e\" shape-rendering=\"crispEdges\">" +
            finder(0, 0) + finder(size - 7, 0) + finder(0, size - 7) + cells + "</svg>"
    }
}
