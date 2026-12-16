package com.nothomealone.settings

import app.cash.turbine.test
import com.nothomealone.auth.MetaCheck
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.version.VersionGate
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalCoroutinesApi::class)
class AboutViewModelTest {
    private val directory = Files.createTempDirectory("about-view-model-test")
    private val external = mutableListOf<String>()

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String) = true

            override fun openExternally(url: String): Boolean {
                external += url
                return true
            }
        }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
        directory.toFile().deleteRecursively()
    }

    /** About on `home.example`, whose `/api/meta` answers [meta], or fails with null. */
    private suspend fun TestScope.model(meta: () -> String?): AboutViewModel {
        val fixture = SignedInFixture(backgroundScope, directory)
        fixture.handler = { request ->
            val body = meta()
            if (request.url.encodedPath == "/api/meta" && body != null) {
                respond(body, headers = fixture.jsonHeaders)
            } else {
                respond("", HttpStatusCode.NotFound)
            }
        }
        fixture.signIn()
        val model = AboutViewModel(fixture.auth, VersionGate(MetaCheck(fixture.client)), testAppInfo, browser)
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun theServerRowsComeFromTheMeta() =
        runTest {
            val model = model { CURRENT }

            val state = model.uiState.first { it.serverRelease != null }

            assertEquals("home.example", state.server)
            assertEquals("1.4.2", state.serverRelease)
            assertEquals("v1", state.apiVersion)
        }

    @Test
    fun checkingSaysTheAppIsUpToDate() =
        runTest {
            val model = model { CURRENT }
            model.notices.test {
                model.onCheckForUpdates()
                assertEquals(AboutNotice.UpToDate, awaitItem())
            }
        }

    @Test
    fun checkingFindsANewerAppWhenTheServerSpeaksANewerApi() =
        runTest {
            val model = model { NEWER }
            model.notices.test {
                model.onCheckForUpdates()
                assertEquals(AboutNotice.NewerApp, awaitItem())
            }
            assertEquals("v1", model.uiState.value.apiVersion)

            model.onUpdate()
            assertEquals(listOf(testAppInfo.appDownloadPage), external)
        }

    @Test
    fun checkingSaysWhenTheServerCantBeReached() =
        runTest {
            val model = model { null }
            model.notices.test {
                model.onCheckForUpdates()
                assertEquals(AboutNotice.Unreachable, awaitItem())
            }
        }

    private companion object {
        const val CURRENT = """{"apiVersions":[{"version":"v1"}],"release":"1.4.2"}"""
        const val NEWER = """{"apiVersions":[{"version":"v1","sunset":"2027-06-01"},{"version":"v2"}],"release":"2.0.0"}"""
    }
}
