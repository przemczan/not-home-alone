package com.nothomealone.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.familyRows
import com.nothomealone.auth.ApiMeta
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.MetaVerdict
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.appApiVersions
import com.nothomealone.platform.AppInfo
import com.nothomealone.version.AppShareAddress
import com.nothomealone.version.AppShareAddresses
import com.nothomealone.version.AppUpdateSource
import com.nothomealone.version.VersionGate
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * About: this build and where it updates from, and the server it talks to, from `/api/meta`
 * as the version check last read it. The direct APK build checks for updates with the same check, which
 * opens the version prompt itself when the server needs a newer app; its App updates installs one
 * (docs/mobile-app/decisions/0026). Sharing the app looks its address up only while the panel is open.
 */
class AboutViewModel(
    private val authRepository: AuthRepository,
    private val versionGate: VersionGate,
    private val appInfo: AppInfo,
    private val shareAddresses: AppShareAddresses,
) : ViewModel() {
    private val checking = MutableStateFlow(false)
    private val sharing = MutableStateFlow<AppSharing>(AppSharing.Closed)
    private var addressLookup: Job? = null
    private val noticeChannel = Channel<AboutNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<AboutNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<AboutUiState> =
        combine(authRepository.session, versionGate.meta, checking, sharing) { session, meta, checking, sharing ->
            val member = (session as? SessionState.SignedIn)?.member
            AboutUiState(
                appVersion = appInfo.versionName,
                updateSource = AppUpdateSource.of(appInfo),
                maySeeServerUpdates = member != null && FamilyRow.Updates in familyRows(member),
                server = (session as? SessionState.SignedIn)?.server?.host,
                serverRelease = meta?.release,
                apiVersion = meta?.let(::commonApiVersion),
                checking = checking,
                sharing = sharing,
            )
        }.stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS),
            AboutUiState(appVersion = appInfo.versionName, updateSource = AppUpdateSource.of(appInfo)),
        )

    init {
        // The app checks at start; one that started offline hasn't heard from the server yet.
        if (versionGate.meta.value == null) viewModelScope.launch { signedInServer()?.let { versionGate.check(it) } }
    }

    /** "Check for updates", in the direct APK build only: the stores update the others. */
    fun onCheckForUpdates() {
        val server = signedInServer() ?: return
        if (checking.value) return
        checking.value = true
        viewModelScope.launch {
            try {
                val notice =
                    when (val verdict = versionGate.check(server)) {
                        is MetaVerdict.Ok -> if (serverSpeaksNewer(verdict.meta)) AboutNotice.NewerApp else AboutNotice.UpToDate

                        // The version gate shows its prompt over the app.
                        is MetaVerdict.AppTooOld, is MetaVerdict.ServerTooOld -> null

                        else -> AboutNotice.Unreachable
                    }
                notice?.let { noticeChannel.send(it) }
            } finally {
                checking.value = false
            }
        }
    }

    /** "Share the app": opens its panel and looks up the address its code holds. */
    fun onShareApp() {
        if (sharing.value != AppSharing.Closed) return
        sharing.value = AppSharing.GettingAddress
        addressLookup = viewModelScope.launch { sharing.value = AppSharing.Ready(shareAddresses.find()) }
    }

    /** Closes the panel, which stops a lookup still running. */
    fun onShareAppClosed() {
        addressLookup?.cancel()
        sharing.value = AppSharing.Closed
    }

    private fun signedInServer() = (authRepository.session.value as? SessionState.SignedIn)?.server

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class AboutUiState(
    val appVersion: String = "",
    val updateSource: AppUpdateSource = AppUpdateSource.Download,
    /** The member may open Server updates, as an admin. */
    val maySeeServerUpdates: Boolean = false,
    /** The server's host, as the member typed it; null while signed out. */
    val server: String? = null,
    /** The server's release; null until a check has answered. */
    val serverRelease: String? = null,
    /** The newest API version the app and the server both speak, such as `v1`. */
    val apiVersion: String? = null,
    /** "Check for updates" is asking the server. */
    val checking: Boolean = false,
    val sharing: AppSharing = AppSharing.Closed,
)

/** The panel of "Share the app". */
sealed interface AppSharing {
    data object Closed : AppSharing

    /** Open, while GitHub is asked for the newest APK. */
    data object GettingAddress : AppSharing

    data class Ready(
        val address: AppShareAddress,
    ) : AppSharing
}

/** A snackbar on About. */
enum class AboutNotice {
    UpToDate,

    /** The server speaks a newer API version than this app: a newer app is out. */
    NewerApp,

    Unreachable,
}

/** The newest of [meta]'s API versions this app speaks too; null with none in common. */
internal fun commonApiVersion(
    meta: ApiMeta,
    appVersions: List<String> = appApiVersions,
): String? =
    meta.apiVersions
        .map { it.version }
        .filter { it in appVersions }
        .maxByOrNull(::versionNumber)

private fun serverSpeaksNewer(
    meta: ApiMeta,
    appVersions: List<String> = appApiVersions,
): Boolean = meta.apiVersions.maxOf { versionNumber(it.version) } > appVersions.maxOf(::versionNumber)

/** The number of a version named `v<number>`, as `/api/meta` names them. */
private fun versionNumber(version: String): Int = version.removePrefix("v").toIntOrNull() ?: 0
