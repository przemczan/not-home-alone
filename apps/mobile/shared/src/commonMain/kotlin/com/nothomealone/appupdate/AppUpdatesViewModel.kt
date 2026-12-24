package com.nothomealone.appupdate

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.NetworkMonitor
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.io.files.Path
import kotlin.time.Clock

/**
 * App updates, the direct APK build's updater (docs/mobile-app/decisions/0026): the app versions on GitHub,
 * newest first, the newest chosen while it is newer than this app, and Install, which downloads the chosen
 * version, verifies it and hands it to Android. Versions older than this app are listed but can't be chosen.
 */
class AppUpdatesViewModel(
    private val releases: GitHubAppReleases,
    private val downloader: AppUpdateDownloader,
    private val installer: AppInstaller,
    private val cache: AppUpdateCache,
    private val browserLauncher: BrowserLauncher,
    private val networkMonitor: NetworkMonitor,
    private val clock: Clock,
    appInfo: AppInfo,
) : ViewModel() {
    private val installedVersion = AppVersion.parse(appInfo.versionName)
    private val state = MutableStateFlow(AppUpdatesUiState(installedVersion = appInfo.versionName))
    private var installJob: Job? = null

    val uiState: StateFlow<AppUpdatesUiState> = state.asStateFlow()

    init {
        viewModelScope.launch {
            // An install that succeeded ended the app before it could empty the cache.
            cache.clear()
            refresh()
        }
        // A list that failed to load offline loads again once the phone is back online.
        viewModelScope.launch {
            networkMonitor.network.drop(1).filterNotNull().collect {
                if (state.value.versions is LoadState.Error) refresh()
            }
        }
    }

    /** Loads the versions, and "Try again" and pull to refresh: a failure keeps what was loaded, as stale. */
    suspend fun refresh() {
        try {
            val versions = releases.versions().map { it.toUpdateVersion(installedVersion) }
            state.update { current ->
                current.copy(
                    versions = LoadState.Content(versions, loadedAt = clock.now()),
                    chosen =
                        current.chosen?.takeIf { chosen -> versions.any { it.version == chosen && it.choosable } }
                            ?: defaultChoice(versions),
                )
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (exception: Exception) {
            state.update { current ->
                val versions = current.versions
                current.copy(
                    versions = if (versions is LoadState.Content) versions.copy(staleError = exception) else LoadState.Error(exception),
                )
            }
        }
    }

    /** "Install <version>" of a version newer than this app's, in what a tap on its row opens. */
    fun onInstallVersion(version: AppVersion) {
        if (installing) return
        val versions = (state.value.versions as? LoadState.Content)?.data ?: return
        if (versions.none { it.version == version && it.choosable }) return
        state.update { it.copy(chosen = version, step = InstallStep.Idle) }
        onInstall()
    }

    /** "Release notes" of a version: its release on GitHub. */
    fun onOpenReleaseNotes(version: UpdateVersion) {
        browserLauncher.openInTab(version.release.pageUrl)
    }

    /** "Install <version>": asks for Android's permission first when the app doesn't have it yet. */
    fun onInstall() {
        if (installing) return
        val release = chosenRelease() ?: return
        if (!installer.mayInstall()) {
            state.update { it.copy(step = InstallStep.AskingPermission) }
            return
        }
        installJob = viewModelScope.launch { install(release) }
    }

    /** The dock's cross while it downloads: nothing is installed, and what was downloaded goes. */
    fun onStopDownload() {
        val download = installJob?.takeIf { state.value.step is InstallStep.Downloading } ?: return
        viewModelScope.launch {
            // Ended first, so its last progress doesn't show after it stopped.
            download.cancelAndJoin()
            state.update { it.copy(step = InstallStep.Idle) }
        }
    }

    /** "Open Android settings" in the permission's explanation. */
    fun onOpenInstallSetting() {
        installer.openInstallSetting()
    }

    /** "Not now" in the permission's explanation. */
    fun onDismissPermission() {
        state.update { if (it.step == InstallStep.AskingPermission) it.copy(step = InstallStep.Idle) else it }
    }

    /** Back on the screen, as from the system setting: the install goes on once the member allowed it. */
    fun onResume() {
        if (state.value.step == InstallStep.AskingPermission && installer.mayInstall()) {
            state.update { it.copy(step = InstallStep.Idle) }
            onInstall()
        }
    }

    private val installing: Boolean get() = installJob?.isActive == true

    private fun chosenRelease(): AppRelease? {
        val chosen = state.value.chosen ?: return null
        return (state.value.versions as? LoadState.Content)
            ?.data
            ?.firstOrNull { it.version == chosen && it.choosable }
            ?.release
    }

    private suspend fun install(release: AppRelease) {
        val step =
            try {
                state.update { it.copy(step = InstallStep.Downloading(progress = null)) }
                val apk = downloader.download(release) { progress -> state.update { it.copy(step = InstallStep.Downloading(progress)) } }
                state.update { it.copy(step = InstallStep.Installing) }
                stepAfter(installOutcome(apk))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: ReleaseVerificationException) {
                InstallStep.Failed(InstallFailure.NotVerified(failure.failure))
            } catch (_: Exception) {
                InstallStep.Failed(InstallFailure.Unreachable)
            } finally {
                withContext(NonCancellable) { cache.clear() }
            }
        state.update { it.copy(step = step) }
    }

    // Android failing to take the APK, such as for want of space, is its refusal, not GitHub out of reach.
    private suspend fun installOutcome(apk: Path): InstallOutcome =
        try {
            installer.install(apk)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            InstallOutcome.Failed(reason = null)
        }

    private fun stepAfter(outcome: InstallOutcome): InstallStep =
        when (outcome) {
            InstallOutcome.Installed -> InstallStep.Idle
            InstallOutcome.Cancelled -> InstallStep.Cancelled
            is InstallOutcome.Failed -> InstallStep.Failed(InstallFailure.Refused(outcome.reason))
        }
}

data class AppUpdatesUiState(
    /** This app's version, as its build names it. */
    val installedVersion: String,
    /** The app versions on GitHub, newest first. */
    val versions: LoadState<List<UpdateVersion>> = LoadState.Loading,
    /** The version Install installs; null while none newer than this app is listed. */
    val chosen: AppVersion? = null,
    val step: InstallStep = InstallStep.Idle,
)

/** One version of the list: [choosable] while it is newer than this app, which Android can install over it. */
data class UpdateVersion(
    val release: AppRelease,
    val installed: Boolean,
    val choosable: Boolean,
) {
    val version: AppVersion get() = release.version
}

/** Where Install is. */
sealed interface InstallStep {
    data object Idle : InstallStep

    /** The app may not install apps yet: the screen says why and offers the system setting. */
    data object AskingPermission : InstallStep

    /** [progress] is null until the APK itself starts to arrive. */
    data class Downloading(
        val progress: DownloadProgress?,
    ) : InstallStep

    /** Android has the APK and asks the member to confirm. */
    data object Installing : InstallStep

    /** The member cancelled Android's confirmation. */
    data object Cancelled : InstallStep

    data class Failed(
        val failure: InstallFailure,
    ) : InstallStep
}

/** Why an install stopped, as the screen says it. */
sealed interface InstallFailure {
    /** GitHub couldn't be reached while downloading. */
    data object Unreachable : InstallFailure

    /** The release's files couldn't be trusted, so nothing was installed. */
    data class NotVerified(
        val reason: ReleaseVerificationFailure,
    ) : InstallFailure

    /** Android refused the APK, with its own [reason] when it gave one. */
    data class Refused(
        val reason: String?,
    ) : InstallFailure
}

/** [this] as the list shows it next to [installed], this app's version; any is choosable when that can't be read. */
internal fun AppRelease.toUpdateVersion(installed: AppVersion?): UpdateVersion =
    UpdateVersion(
        release = this,
        installed = version == installed,
        choosable = installed == null || version > installed,
    )

/** The newest version, when it can be chosen: none when this app is the newest already. */
internal fun defaultChoice(versions: List<UpdateVersion>): AppVersion? = versions.firstOrNull()?.takeIf { it.choosable }?.version
