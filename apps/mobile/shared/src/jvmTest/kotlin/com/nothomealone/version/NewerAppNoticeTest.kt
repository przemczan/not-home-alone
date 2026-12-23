package com.nothomealone.version

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import com.nothomealone.data.api.appApiVersions
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.http.headersOf
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import okio.Path.Companion.toOkioPath
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Clock

@OptIn(ExperimentalTestApi::class)
class NewerAppNoticeTest {
    private val directory = Files.createTempDirectory("newer-app-notice-test")
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val external = mutableListOf<String>()

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String) = true

            override fun openExternally(url: String): Boolean {
                external += url
                return true
            }
        }

    @AfterTest
    fun cleanUp() {
        scope.cancel()
        directory.toFile().deleteRecursively()
    }

    /** Updates from the notice of the build [appInfo] describes, on an API version the server deprecated; answers the App updates it opened. */
    private fun bannerUpdate(appInfo: AppInfo): Int {
        var appUpdatesOpened = 0
        runComposeUiTest {
            val apiDeprecation =
                ApiDeprecation().apply { onResponse("/api/${appApiVersions.last()}/members", headersOf("Deprecation", "true")) }
            val preferences =
                DevicePreferences(
                    PreferenceDataStoreFactory.createWithPath(scope = scope) {
                        directory.resolve("device_${appInfo.buildFlavor}_${appInfo.installerPackage}.preferences_pb").toOkioPath()
                    },
                )
            setContent {
                NhaTheme {
                    val notice =
                        newerAppNotice(
                            onOpenAppUpdates = { appUpdatesOpened++ },
                            apiDeprecation = apiDeprecation,
                            devicePreferences = preferences,
                            appInfo = appInfo,
                            browserLauncher = browser,
                            clock = Clock.System,
                        )
                    if (notice != null) DockButtonRow(text = "Update", onClick = notice.onUpdate)
                }
            }
            waitFor(hasText("Update") and hasRole(Role.Button))
            onNode(hasText("Update") and hasRole(Role.Button)).performClick()
            waitForIdle()
        }
        return appUpdatesOpened
    }

    @Test
    fun theDirectApkBuildsUpdateOpensAppUpdates() {
        assertEquals(1, bannerUpdate(testAppInfo))
        assertEquals(emptyList(), external)
    }

    @Test
    fun theStoreBuildsUpdateOpensTheirStore() {
        assertEquals(0, bannerUpdate(testAppInfo.copy(buildFlavor = "play")))
        assertEquals(0, bannerUpdate(testAppInfo.copy(installerPackage = "org.fdroid.fdroid")))

        assertEquals(
            listOf(
                testAppInfo.copy(buildFlavor = "play").updatePage(),
                testAppInfo.copy(installerPackage = "org.fdroid.fdroid").updatePage(),
            ),
            external,
        )
        assertEquals(2, external.distinct().size)
    }
}
