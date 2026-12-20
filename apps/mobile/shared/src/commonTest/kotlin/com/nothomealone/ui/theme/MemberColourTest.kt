package com.nothomealone.ui.theme

import kotlin.test.Test
import kotlin.test.assertEquals

class MemberColourTest {
    @Test
    fun aNameIsItsThemesToken() {
        assertEquals(LightColors.members.red, memberColourOf("red", LightColors))
        assertEquals(DarkColors.members.violet, memberColourOf("violet", DarkColors))
        assertEquals(LightColors.members.teal, memberColourOf("teal", LightColors))
    }

    @Test
    fun noColourOrAnUnknownOneIsTeal() {
        assertEquals(LightColors.members.teal, memberColourOf(null, LightColors))
        assertEquals(LightColors.members.teal, memberColourOf("ember", LightColors))
        assertEquals(DarkColors.members.teal, memberColourOf("#3a7bd", DarkColors))
    }

    @Test
    fun aPickedColourIsMixedOverTheLightCardAndBlack() {
        val colour = memberColourOf("#3a7bd5", LightColors)

        assertEquals("#3a7bd5", colour.color.toRgb().toHex())
        // 12% over the white card; 40% over black.
        assertEquals("#e7effa", colour.subtle.toRgb().toHex())
        assertEquals("#173155", colour.foreground.toRgb().toHex())
    }

    @Test
    fun aPickedColourIsMixedOverTheDarkCardAndWhite() {
        val colour = memberColourOf("#e0457b", DarkColors)

        assertEquals("#e0457b", colour.color.toRgb().toHex())
        // 25% over the #181817 card; 40% over white.
        assertEquals("#4a2330", colour.subtle.toRgb().toHex())
        assertEquals("#f3b5ca", colour.foreground.toRgb().toHex())
    }
}
