package com.nothomealone.appupdate

import android.content.pm.PackageInstaller
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** How a PackageInstaller session's final status reads (docs/mobile-app/decisions/0026). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class InstallOutcomeTest {
    @Test
    fun successIsInstalled() {
        assertEquals(InstallOutcome.Installed, installOutcomeOf(PackageInstaller.STATUS_SUCCESS, null))
        assertEquals(InstallOutcome.Installed, installOutcomeOf(PackageInstaller.STATUS_SUCCESS, "INSTALL_SUCCEEDED"))
    }

    @Test
    fun anAbortedSessionIsCancelled() {
        // The member tapped Cancel in Android's confirmation.
        assertEquals(InstallOutcome.Cancelled, installOutcomeOf(PackageInstaller.STATUS_FAILURE_ABORTED, "User rejected permissions"))
    }

    @Test
    fun everyOtherStatusFailsWithAndroidsReason() {
        listOf(
            PackageInstaller.STATUS_FAILURE,
            PackageInstaller.STATUS_FAILURE_BLOCKED,
            PackageInstaller.STATUS_FAILURE_CONFLICT,
            PackageInstaller.STATUS_FAILURE_INCOMPATIBLE,
            PackageInstaller.STATUS_FAILURE_INVALID,
            PackageInstaller.STATUS_FAILURE_STORAGE,
        ).forEach { status ->
            assertEquals(
                InstallOutcome.Failed("INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match"),
                installOutcomeOf(status, "INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match"),
            )
        }
    }

    @Test
    fun aFailureWithNoReasonSaysNone() {
        assertEquals(InstallOutcome.Failed(null), installOutcomeOf(PackageInstaller.STATUS_FAILURE, null))
        assertEquals(InstallOutcome.Failed(null), installOutcomeOf(PackageInstaller.STATUS_FAILURE_CONFLICT, ""))
        assertEquals(InstallOutcome.Failed(null), installOutcomeOf(PackageInstaller.STATUS_FAILURE_INVALID, "  "))
    }
}
