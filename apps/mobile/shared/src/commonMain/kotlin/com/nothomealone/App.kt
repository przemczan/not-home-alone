package com.nothomealone

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.setSingletonImageLoaderFactory
import com.nothomealone.applock.AppLockHost
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.ServerAddressLinks
import com.nothomealone.auth.SessionState
import com.nothomealone.files.FileTransfers
import com.nothomealone.files.upload.TusUploadQueue
import com.nothomealone.language.ProvideAppLanguage
import com.nothomealone.live.LiveUpdatesClient
import com.nothomealone.location.phone.LocationSharingStarter
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.appImageLoader
import com.nothomealone.shell.AppShell
import com.nothomealone.shoppinglist.data.OutboxSender
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.SystemFollowsTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.UpdateAppScreen
import com.nothomealone.version.UpdateServerScreen
import com.nothomealone.version.VersionGate
import com.nothomealone.version.VersionPrompt
import com.nothomealone.version.rememberServerChange
import com.nothomealone.version.serverChangePanel
import io.ktor.client.HttpClient
import kotlinx.coroutines.launch
import org.koin.compose.koinInject

/**
 * The app's root: the theme and language this phone chose (docs/mobile-app/decisions/0019), and the navigation graph every screen hangs from (docs/mobile-app/decisions/0009).
 * It reads the kept session at start and routes on it: the server's address with no server, sign-in when signed out,
 * the shell signed in. A version prompt covers everything while the app and the server share
 * no API version (docs/mobile-app/decisions/0018); its system back calls [onLeaveApp], which closes the app.
 * The app lock covers that too (docs/mobile-app/decisions/0043); its system back calls [onHideApp], which keeps the app in memory.
 * With [lockHasOwnWindow] the platform draws the lock screen in a window of its own, over this one.
 * [debugTools] adds the screens only the debug build has, such as the component catalogue.
 */
@Composable
fun App(
    debugTools: Boolean = false,
    lockHasOwnWindow: Boolean = false,
    onLeaveApp: () -> Unit = {},
    onHideApp: () -> Unit = {},
) {
    val httpClient = koinInject<HttpClient>()
    // Before any image loads: photos and chat's images need the bearer token.
    setSingletonImageLoaderFactory { context -> appImageLoader(context) { httpClient } }
    InPhoneLook { AppContent(debugTools, lockHasOwnWindow, onLeaveApp, onHideApp) }
}

/** [content] in the theme and the language this phone chose; the root of each window of the app needs it. */
@Composable
internal fun InPhoneLook(content: @Composable () -> Unit) {
    val devicePreferences = koinInject<DevicePreferences>()
    val themeMode by devicePreferences.themeMode.collectAsStateWithLifecycle(ThemeMode.Auto)
    SystemFollowsTheme(themeMode)
    NhaTheme(mode = themeMode) { ProvideAppLanguage(content = content) }
}

@Composable
private fun AppContent(
    debugTools: Boolean,
    lockHasOwnWindow: Boolean,
    onLeaveApp: () -> Unit,
    onHideApp: () -> Unit,
) {
    val authRepository = koinInject<AuthRepository>()
    val versionGate = koinInject<VersionGate>()
    val session by authRepository.session.collectAsStateWithLifecycle()
    val prompt by versionGate.prompt.collectAsStateWithLifecycle()
    var checkedAtStart by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        authRepository.restore()
        authRepository.session.value.server
            ?.let { versionGate.check(it) }
        checkedAtStart = true
    }
    val serverAddressLinks = koinInject<ServerAddressLinks>()
    LaunchedEffect(Unit) { serverAddressLinks.follow() }
    val liveUpdatesClient = koinInject<LiveUpdatesClient>()
    // For the app's life: it opens the socket only while signed in, in the foreground and online.
    LaunchedEffect(Unit) { liveUpdatesClient.run() }
    val outboxSender = koinInject<OutboxSender>()
    // For the app's life too: it sends the shopping list's changes made offline once it can.
    LaunchedEffect(Unit) { outboxSender.run() }
    val uploadQueue = koinInject<TusUploadQueue>()
    // And the uploads of chat and documents: they pause offline, go on when back, and resume what a killed app left on sign-in.
    LaunchedEffect(Unit) { uploadQueue.run() }
    val fileTransfers = koinInject<FileTransfers>()
    // A copy opened in another app goes, should the app have been killed before the member came back from it.
    LaunchedEffect(Unit) { fileTransfers.deleteOpened() }
    val locationSharingStarter = koinInject<LocationSharingStarter>()
    // And the location service: it runs while the member shares, and stops on sign-out or without edit.
    LaunchedEffect(Unit) { locationSharingStarter.run() }
    VersionRecheck(server = session.server.takeIf { checkedAtStart }, versionGate = versionGate)

    Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        AppLockHost(session = session, onHideApp = onHideApp, hasOwnWindow = lockHasOwnWindow) {
            // Starting: the background only, for the moment the kept session takes to read.
            if (session != SessionState.Starting) {
                // Under a version prompt the screens stay, so nothing is lost, but can't be reached.
                val covered = if (prompt != null) Modifier.clearAndSetSemantics {} else Modifier
                Box(modifier = covered) { AppShell(session = session, debugTools = debugTools) }
            }
            prompt?.let { VersionPromptScreen(it, authRepository, versionGate, onLeaveApp) }
        }
    }
}

/** Checks the server's versions again on returning to the foreground, once the check at start is done. */
@Composable
private fun VersionRecheck(
    server: ServerAddress?,
    versionGate: VersionGate,
) {
    val scope = rememberCoroutineScope()
    LifecycleResumeEffect(server) {
        val check = server?.let { scope.launch { versionGate.onForeground(it) } }
        onPauseOrDispose { check?.cancel() }
    }
}

@Composable
private fun VersionPromptScreen(
    prompt: VersionPrompt,
    authRepository: AuthRepository,
    versionGate: VersionGate,
    onLeaveApp: () -> Unit,
) {
    val focusManager = LocalFocusManager.current
    // The keyboard of a field underneath goes down.
    LaunchedEffect(Unit) { focusManager.clearFocus(force = true) }
    val serverChange = rememberServerChange(authRepository, versionGate)
    val question = serverChangePanel(serverChange)
    when (prompt) {
        is VersionPrompt.UpdateApp -> UpdateAppScreen(prompt, serverChange::start, onLeaveApp, question)
        is VersionPrompt.UpdateServer -> UpdateServerScreen(prompt, serverChange::start, onLeaveApp, question)
    }
}

/** The server the session is on, null with none chosen yet. */
internal val SessionState.server: ServerAddress?
    get() =
        when (this) {
            is SessionState.SignedIn -> server
            is SessionState.SignedOut -> server
            is SessionState.NoServer, SessionState.Starting -> null
        }
