package com.nothomealone.settings

import app.cash.turbine.test
import com.nothomealone.appupdate.GitHubAppReleases
import com.nothomealone.appupdate.TestGitHub
import com.nothomealone.appupdate.gitHubRelease
import com.nothomealone.auth.MetaCheck
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.platform.AppInfo
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.ui.StartedViewModels
import com.nothomealone.version.AppShareAddresses
import com.nothomealone.version.AppSharePage
import com.nothomealone.version.VersionGate
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class AboutViewModelTest {
    private val directory = Files.createTempDirectory("about-view-model-test")

    private val viewModels = StartedViewModels()
    private val gitHub = TestGitHub()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        viewModels.end()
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
        val model = viewModels.add(aboutViewModel(fixture))
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private fun aboutViewModel(
        fixture: SignedInFixture,
        appInfo: AppInfo = testAppInfo,
    ) = AboutViewModel(
        fixture.auth,
        VersionGate(MetaCheck(fixture.client)),
        appInfo,
        AppShareAddresses(appInfo, GitHubAppReleases(gitHub.client, appInfo.releaseRepository)),
    )

    /**
     * Runs [test] on About of [appInfo], signed out. In real time, as the clock of `runTest` would run out the
     * wait for GitHub at once.
     */
    private fun sharingTest(
        appInfo: AppInfo = testAppInfo,
        test: suspend (AboutViewModel) -> Unit,
    ) = runBlocking {
        val background = CoroutineScope(Dispatchers.Unconfined + Job())
        try {
            val model = viewModels.add(aboutViewModel(SignedInFixture(background, directory), appInfo))
            background.launch { model.uiState.collect {} }
            withTimeout(5.seconds) { test(model) }
        } finally {
            background.cancel()
        }
    }

    @Test
    fun gitHubIsAskedOnlyOnceThePanelOpens() =
        sharingTest { model ->
            gitHub.releases += gitHubRelease("web-1.4.0_mobile-0.4.0")
            assertEquals(AppSharing.Closed, model.uiState.value.sharing)
            assertEquals(emptyList(), gitHub.requested)

            model.onShareApp()

            val shared = model.uiState.map { it.sharing }.first { it is AppSharing.Ready } as AppSharing.Ready
            assertEquals(AppSharePage.NewestApk, shared.address.opens)
            assertEquals(1, gitHub.requested.size)
        }

    @Test
    fun closingThePanelStopsAskingGitHub() =
        sharingTest { model ->
            gitHub.apiStuck = true
            model.onShareApp()
            assertEquals(AppSharing.GettingAddress, model.uiState.value.sharing)
            gitHub.apiAsked.await()

            model.onShareAppClosed()

            gitHub.apiGivenUp.await()
            assertEquals(AppSharing.Closed, model.uiState.value.sharing)
        }

    @Test
    fun aStoresAddressIsThereAtOnceWithoutAskingGitHub() =
        sharingTest(testAppInfo.copy(buildFlavor = "play")) { model ->
            model.onShareApp()

            assertEquals(AppSharePage.PlayStore, (model.uiState.value.sharing as AppSharing.Ready).address.opens)
            assertEquals(emptyList(), gitHub.requested)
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
            // The notice and the state come by separate paths, so either may be first.
            val state = model.uiState.first { it.apiVersion != null }
            assertEquals("v1", state.apiVersion)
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
