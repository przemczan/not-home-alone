package com.nothomealone.appupdate

import com.nothomealone.data.api.testAppInfo
import com.nothomealone.data.cache.LoadState
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.notifications.push.devicePreferencesInMemory
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.ui.StartedViewModels
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.io.files.Path
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.time.Clock
import kotlin.time.Instant

/** App updates on GitHub's mock, for this app at testAppInfo's 0.1.0, with the tests' own signing key pinned. */
@OptIn(ExperimentalCoroutinesApi::class)
class AppUpdatesViewModelTest {
    private val directory = Files.createTempDirectory("app-updates-view-model-test").toFile()
    private val cacheDirectory = File(directory, "app-updates")
    private val cache = AppUpdateCache(Path(cacheDirectory.path))
    private val gitHub = TestGitHub()
    private val signer = TestSigner()
    private val installer = FakeAppInstaller()
    private val network = FakeNetworkMonitor()
    private val preferences = devicePreferencesInMemory()
    private val tabs = CopyOnWriteArrayList<String>()
    private val apk = ByteArray(4096) { it.toByte() }

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String): Boolean {
                tabs += url
                return true
            }

            override fun openExternally(url: String) = true
        }

    private val clock =
        object : Clock {
            override fun now(): Instant = loadedAt
        }

    private lateinit var newest: AppRelease
    private lateinit var newer: AppRelease

    private val viewModels = StartedViewModels()

    @BeforeTest
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        newest = gitHub.publish("0.3.0", apk, signer, publishedAt = "2027-03-01T10:00:00Z")
        newer = gitHub.publish("0.2.0", apk, signer, publishedAt = "2027-02-01T10:00:00Z")
        gitHub.publish("0.1.0", apk, signer, publishedAt = "2027-01-01T10:00:00Z")
        gitHub.publish("0.0.9", apk, signer, publishedAt = "2026-12-01T10:00:00Z")
    }

    @AfterTest
    fun reset() {
        viewModels.end()
        Dispatchers.resetMain()
        directory.deleteRecursively()
    }

    private fun model(appInfo: AppInfo = testAppInfo) =
        viewModels.add(
            AppUpdatesViewModel(
                releases = GitHubAppReleases(gitHub.client, testRepository),
                downloader = AppUpdateDownloader(gitHub.client, listOf(signer.key), cache),
                installer = installer,
                cache = cache,
                browserLauncher = browser,
                networkMonitor = network,
                clock = clock,
                devicePreferences = preferences,
                appInfo = appInfo,
            ),
        )

    /** The ViewModel once its first load ended. */
    private suspend fun TestScope.loaded(appInfo: AppInfo = testAppInfo): AppUpdatesViewModel {
        val model = model(appInfo)
        model.uiState.first { it.versions != LoadState.Loading }
        return model
    }

    private suspend fun AppUpdatesViewModel.stepAfter(predicate: (InstallStep) -> Boolean): InstallStep =
        uiState
            .first {
                predicate(it.step)
            }.step

    private fun cached(): List<String> = cacheDirectory.list()?.toList().orEmpty()

    @Test
    fun theVersionsLoadNewestFirstWithTheNewestChosen() =
        runTest {
            val model = loaded()
            val state = model.uiState.value

            assertEquals("0.1.0", state.installedVersion)
            val versions = assertIs<LoadState.Content<List<UpdateVersion>>>(state.versions)
            assertEquals(loadedAt, versions.loadedAt)
            assertEquals(listOf("0.3.0", "0.2.0", "0.1.0", "0.0.9"), versions.data.map { it.version.toString() })
            assertEquals(listOf(true, true, false, false), versions.data.map { it.choosable })
            assertEquals(listOf(false, false, true, false), versions.data.map { it.installed })
            assertEquals(newest.version, state.chosen)
            assertEquals(InstallStep.Idle, state.step)
        }

    @Test
    fun nothingIsChosenWhenThisAppIsTheNewest() =
        runTest {
            gitHub.releases.removeIf { it.tagName.endsWith("0.3.0") || it.tagName.endsWith("0.2.0") }
            val model = loaded()

            assertNull(model.uiState.value.chosen)
            model.onInstall()
            assertEquals(InstallStep.Idle, model.uiState.value.step)
        }

    @Test
    fun onlyANewerVersionInstallsAndARefreshKeepsIt() =
        runTest {
            val model = loaded()

            model.onInstallVersion(AppVersion(0, 1, 0))
            model.onInstallVersion(AppVersion(0, 0, 9))
            model.onInstallVersion(AppVersion(9, 9, 9))
            assertEquals(newest.version, model.uiState.value.chosen)
            assertEquals(InstallStep.Idle, model.uiState.value.step)

            model.onInstallVersion(newer.version)
            installer.awaitApks(1)
            installer.answer(InstallOutcome.Cancelled)
            model.stepAfter { it == InstallStep.Cancelled }
            model.refresh()
            assertEquals(newer.version, model.uiState.value.chosen)
        }

    /** The list once the switch is at [include] and it loaded, as the versions' names. */
    private suspend fun AppUpdatesViewModel.listedWith(include: Boolean): List<String> {
        onIncludeBetas(include)
        val state = uiState.first { it.includeBetas == include && BETA in it.names() == include }
        return state.names()
    }

    private fun AppUpdatesUiState.names() = (versions as? LoadState.Content)?.data.orEmpty().map { it.version.toString() }

    @Test
    fun betasAreOfferedOnlyWhileThisPhoneIncludesThem() =
        runTest {
            val beta = gitHub.publish(BETA, apk, signer)
            val model = loaded()
            assertEquals(false, model.uiState.value.includeBetas)
            assertEquals(newest.version, model.uiState.value.chosen)

            assertEquals(listOf(BETA, "0.3.0", "0.2.0", "0.1.0", "0.0.9"), model.listedWith(include = true))
            assertEquals(beta.version, model.uiState.value.chosen)

            // Kept on this phone for the next time the screen opens.
            val reopened = loaded()
            assertEquals(true, reopened.uiState.value.includeBetas)
            assertEquals(beta.version, reopened.uiState.value.chosen)

            assertEquals(listOf("0.3.0", "0.2.0", "0.1.0", "0.0.9"), model.listedWith(include = false))
            assertEquals(newest.version, model.uiState.value.chosen)
        }

    @Test
    fun switchedOffBetasGoEvenWhenGitHubCantBeReached() =
        runTest {
            gitHub.publish(BETA, apk, signer)
            preferences.setIncludeAppBetas(true)
            val model = loaded()
            gitHub.apiUnreachable = true

            model.listedWith(include = false)

            assertEquals(newest.version, model.uiState.value.chosen)
        }

    @Test
    fun onABetaTheStableReleaseIsOfferedWithBetasOff() =
        runTest {
            gitHub.publish("0.4.0-beta.2", apk, signer)
            val onBeta = testAppInfo.copy(versionName = BETA)
            assertNull(loaded(onBeta).uiState.value.chosen)

            val stable = gitHub.publish("0.4.0", apk, signer)

            assertEquals(stable.version, loaded(onBeta).uiState.value.chosen)
        }

    @Test
    fun aBuildItsStoreUpdatesHasNoSwitchForBetas() =
        runTest {
            gitHub.publish(BETA, apk, signer)
            preferences.setIncludeAppBetas(true)

            val state = loaded(testAppInfo.copy(buildFlavor = "play")).uiState.value

            assertNull(state.includeBetas)
            assertEquals(false, BETA in state.names())
        }

    @Test
    fun aStoppedDownloadInstallsNothingAndCanStartAgain() =
        runTest {
            gitHub.stuck += newest.apk.url
            val model = loaded()
            model.onInstall()
            model.stepAfter { it is InstallStep.Downloading }

            model.onStopDownload()
            model.stepAfter { it == InstallStep.Idle }
            assertEquals(emptyList(), cached())
            assertEquals(emptyList(), installer.apks)

            gitHub.stuck.clear()
            model.onInstall()
            installer.awaitApks(1)
            installer.answer(InstallOutcome.Installed)
        }

    @Test
    fun installHandsTheVerifiedApkToAndroidThenEmptiesTheCache() =
        runTest {
            val model = loaded()

            model.onInstallVersion(newer.version)
            installer.awaitApks(1)
            assertEquals(InstallStep.Installing, model.uiState.value.step)

            assertEquals(listOf("nothomealone-0.2.0.apk"), installer.apks.map { File(it.toString()).name })
            assertContentEquals(apk, installer.bytes.single())
            installer.answer(InstallOutcome.Installed)
            assertEquals(InstallStep.Idle, model.stepAfter { it == InstallStep.Idle })
            assertEquals(emptyList(), cached())
        }

    @Test
    fun aCancelledOrRefusedInstallSaysSo() =
        runTest {
            val model = loaded()
            listOf(
                InstallOutcome.Cancelled to InstallStep.Cancelled,
                InstallOutcome.Failed("INSTALL_FAILED_UPDATE_INCOMPATIBLE") to
                    InstallStep.Failed(InstallFailure.Refused("INSTALL_FAILED_UPDATE_INCOMPATIBLE")),
                InstallOutcome.Failed(null) to InstallStep.Failed(InstallFailure.Refused(null)),
            ).forEach { (outcome, step) ->
                model.onInstall()
                installer.awaitApks(installer.apks.size + 1)
                installer.answer(outcome)

                assertEquals(step, model.stepAfter { it == step })
                assertEquals(emptyList(), cached())
            }
            assertEquals(3, installer.apks.size)
        }

    @Test
    fun androidFailingToTakeTheApkIsItsRefusalNotGitHubOutOfReach() =
        runTest {
            installer.failure = IOException("No space left on device")
            val model = loaded()

            model.onInstall()

            assertEquals(InstallStep.Failed(InstallFailure.Refused(null)), model.stepAfter { it is InstallStep.Failed })
            assertEquals(emptyList(), cached())
        }

    @Test
    fun anApkLeftByAnInstallThatEndedTheAppIsDeletedWhenTheScreenOpens() =
        runTest {
            cacheDirectory.mkdirs()
            File(cacheDirectory, "nothomealone-0.1.0.apk").writeText("installed before")

            loaded()

            assertEquals(emptyList(), cached())
        }

    @Test
    fun anApkThatDoesntMatchItsChecksumIsNeverInstalled() =
        runTest {
            gitHub.files[newest.apk.url] = apk.copyOf().also { it[0] = 1 }
            val model = loaded()

            model.onInstall()

            assertEquals(
                InstallStep.Failed(InstallFailure.NotVerified(ReleaseVerificationFailure.HashMismatch)),
                model.stepAfter { it is InstallStep.Failed },
            )
            assertEquals(emptyList(), installer.apks)
            assertEquals(emptyList(), cached())
        }

    @Test
    fun aReleaseSignedByAnotherKeyIsNeverDownloaded() =
        runTest {
            newest = gitHub.publish("0.4.0", apk, TestSigner())
            val model = loaded()
            assertEquals(newest.version, model.uiState.value.chosen)

            model.onInstall()

            assertEquals(
                InstallStep.Failed(InstallFailure.NotVerified(ReleaseVerificationFailure.BadSignature)),
                model.stepAfter { it is InstallStep.Failed },
            )
            assertEquals(false, newest.apk.url in gitHub.requested)
        }

    @Test
    fun aDownloadThatBreaksOffSaysGitHubIsOutOfReach() =
        runTest {
            gitHub.failing += newest.apk.url
            val model = loaded()

            model.onInstall()

            assertEquals(InstallStep.Failed(InstallFailure.Unreachable), model.stepAfter { it is InstallStep.Failed })
            assertEquals(emptyList(), cached())
        }

    @Test
    fun installAsksForThePermissionFirstAndGoesOnOnceItIsGiven() =
        runTest {
            installer.allowed = false
            val model = loaded()

            model.onInstall()
            assertEquals(InstallStep.AskingPermission, model.uiState.value.step)
            model.onOpenInstallSetting()
            assertEquals(1, installer.settingsOpened)

            // Back without allowing it: still asking.
            model.onResume()
            assertEquals(InstallStep.AskingPermission, model.uiState.value.step)

            installer.allowed = true
            model.onResume()
            installer.awaitApks(1)
            installer.answer(InstallOutcome.Installed)
            model.stepAfter { it == InstallStep.Idle }

            assertEquals(1, installer.apks.size)
        }

    @Test
    fun notNowPutsThePermissionAway() =
        runTest {
            installer.allowed = false
            val model = loaded()
            model.onInstall()

            model.onDismissPermission()
            assertEquals(InstallStep.Idle, model.uiState.value.step)

            // Back on the screen later, allowed or not, nothing installs.
            installer.allowed = true
            model.onResume()
            assertEquals(InstallStep.Idle, model.uiState.value.step)
            assertEquals(emptyList(), installer.apks)
        }

    @Test
    fun releaseNotesOpenTheReleaseOnGitHub() =
        runTest {
            val model = loaded()
            val version = (model.uiState.value.versions as LoadState.Content).data.first()

            model.onOpenReleaseNotes(version)

            assertEquals(listOf("https://github.com/$testRepository/releases/tag/web-1.0.0_mobile-0.3.0"), tabs)
        }

    @Test
    fun aRefusalWithNothingLoadedIsAnError() =
        runTest {
            gitHub.apiStatus = HttpStatusCode.Forbidden
            val model = loaded()

            val error = assertIs<LoadState.Error>(model.uiState.value.versions)
            assertEquals(403, assertIs<GitHubRefusedException>(error.cause).status)
            assertNull(model.uiState.value.chosen)
        }

    @Test
    fun aListThatFailedOfflineLoadsOnceThePhoneIsBackOnline() =
        runTest {
            gitHub.apiUnreachable = true
            network.network.value = null
            val model = loaded()
            assertIs<LoadState.Error>(model.uiState.value.versions)

            gitHub.apiUnreachable = false
            network.network.value = "wifi-2"

            val state = model.uiState.first { it.versions is LoadState.Content }
            assertEquals(newest.version, state.chosen)
        }

    @Test
    fun aFailedRefreshKeepsTheListAsStale() =
        runTest {
            val model = loaded()
            gitHub.apiStatus = HttpStatusCode.Forbidden

            model.refresh()

            val versions = assertIs<LoadState.Content<List<UpdateVersion>>>(model.uiState.value.versions)
            assertEquals(4, versions.data.size)
            assertIs<GitHubRefusedException>(versions.staleError)
            assertEquals(newest.version, model.uiState.value.chosen)
        }

    private companion object {
        const val BETA = "0.4.0-beta.1"
        val loadedAt: Instant = Instant.parse("2027-03-05T09:00:00Z")
    }
}

/** Android's installer, answering each install as the test says once it has the APK. */
internal class FakeAppInstaller : AppInstaller {
    @Volatile
    var allowed = true

    @Volatile
    var settingsOpened = 0

    /** Thrown by every install instead of handing the APK over, as Android failing to take it. */
    @Volatile
    var failure: Exception? = null

    /** The APKs handed over, and their bytes as they were then. */
    val apks = CopyOnWriteArrayList<Path>()
    val bytes = CopyOnWriteArrayList<ByteArray>()

    @Volatile
    private var outcome = CompletableDeferred<InstallOutcome>()

    private val handedOver = MutableStateFlow(0)

    /** Waits until Android has been handed [count] APKs in all, the last one waiting for [answer]. */
    suspend fun awaitApks(count: Int) {
        handedOver.first { it >= count }
    }

    /** Ends the install waiting for its outcome with [answer]. */
    fun answer(answer: InstallOutcome) {
        val waiting = outcome
        outcome = CompletableDeferred()
        waiting.complete(answer)
    }

    override fun mayInstall() = allowed

    override fun openInstallSetting() {
        settingsOpened++
    }

    override suspend fun install(apk: Path): InstallOutcome {
        failure?.let { throw it }
        bytes += File(apk.toString()).readBytes()
        apks += apk
        val waiting = outcome
        handedOver.value = apks.size
        return waiting.await()
    }
}
