package com.nothomealone

import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_app_sign_in_invalid_title
import com.nothomealone.resources.accounts_audit_details_admin_reset_sessions_ended
import com.nothomealone.resources.accounts_setup_family_name_hint
import kotlinx.coroutines.test.runTest
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.getString
import kotlin.test.Test
import kotlin.test.assertEquals

// The resources pnpm translations:mobile writes read back as the member sees them: its escapes and
// placeholders are the ones Compose resolves (docs/mobile-app/decisions/0007).
class StringResourcesTest {
    @Test
    fun readsEscapedQuotes() =
        runTest {
            assertEquals("This app link doesn't work", getString(Res.string.accounts_app_sign_in_invalid_title))
            assertEquals(
                "Such as \"Kowalscy\". Up to 40 characters. It shows in the app, never on the sign-in page.",
                getString(Res.string.accounts_setup_family_name_hint, "40"),
            )
        }

    @Test
    fun readsPluralsWithTheirCount() =
        runTest {
            assertEquals("1 session ended.", getPluralString(Res.plurals.accounts_audit_details_admin_reset_sessions_ended, 1, 1))
            assertEquals("3 sessions ended.", getPluralString(Res.plurals.accounts_audit_details_admin_reset_sessions_ended, 3, 3))
        }
}
