package com.nothomealone.di

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room3.Room
import coil3.PlatformContext
import com.nothomealone.applock.RecentApps
import com.nothomealone.applock.UnlockPrompt
import com.nothomealone.appupdate.AppInstaller
import com.nothomealone.appupdate.AppUpdateCache
import com.nothomealone.appupdate.InstallOutcome
import com.nothomealone.auth.PhoneAccountSignIn
import com.nothomealone.auth.passkeys.PasskeyPrompt
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.data.local.AppDatabaseConstructor
import com.nothomealone.data.local.buildAppDatabase
import com.nothomealone.files.FileTransfers
import com.nothomealone.files.JvmFileTransfers
import com.nothomealone.files.upload.JvmUploadFileStore
import com.nothomealone.files.upload.UploadFileStore
import com.nothomealone.language.SystemAppLocales
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.PlainFamilyMap
import com.nothomealone.location.phone.BackgroundLocationPermission
import com.nothomealone.location.phone.BatteryLevel
import com.nothomealone.location.phone.JvmLocationServiceControl
import com.nothomealone.location.phone.JvmLocationSource
import com.nothomealone.location.phone.JvmPhoneLocationMonitor
import com.nothomealone.location.phone.LocationJournal
import com.nothomealone.location.phone.LocationServiceControl
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.MovementDetector
import com.nothomealone.location.phone.PauseEndAlarm
import com.nothomealone.location.phone.PhoneLocationMonitor
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.location.setup.JvmPhoneSetup
import com.nothomealone.location.setup.PhoneSetup
import com.nothomealone.notifications.push.NoNotificationPermission
import com.nothomealone.notifications.push.NoPushConnector
import com.nothomealone.notifications.push.NotificationPermission
import com.nothomealone.notifications.push.PushConnector
import com.nothomealone.platform.AppForeground
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.InMemorySecureStore
import com.nothomealone.platform.JvmAppForeground
import com.nothomealone.platform.JvmMapsLauncher
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.platform.JvmSystemAppLocales
import com.nothomealone.platform.JvmTextSharer
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.platform.SecureStore
import com.nothomealone.platform.TextSharer
import com.nothomealone.platform.TimeSinceStart
import com.nothomealone.settings.OpenSourceLibraries
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import kotlinx.io.files.Path
import okio.Path.Companion.toOkioPath
import org.koin.core.module.Module
import org.koin.dsl.module
import java.nio.file.Files
import kotlin.time.Duration.Companion.nanoseconds

/**
 * The desktop JVM runs the tests only (docs/mobile-app/decisions/0010): settings go to a fresh temporary
 * file, secrets and the database stay in memory, upload copies and saved files go to fresh temporary folders,
 * no browser, account picker or share sheet opens, places "open" in a [JvmMapsLauncher], text is "shared" to a [JvmTextSharer], the app is online and in the foreground, and it ships no
 * libraries to list, and push has no distributor. Location gives no fixes and senses no movement or battery,
 * its service only says whether it was started, and the phone lacks nothing for it. The map is a plain
 * stand-in, with no map engine.
 */
actual val platformModule: Module =
    module {
        single<HttpClientEngine> { OkHttp.create() }
        single<PlatformContext> { PlatformContext.INSTANCE }
        single {
            val file = Files.createTempDirectory("nothomealone").resolve("device_settings.preferences_pb")
            DeviceSettings(PreferenceDataStoreFactory.createWithPath { file.toOkioPath() })
        }
        single {
            val file = Files.createTempDirectory("nothomealone").resolve("device_preferences.preferences_pb")
            DevicePreferences(PreferenceDataStoreFactory.createWithPath { file.toOkioPath() })
        }
        single<SystemAppLocales> { JvmSystemAppLocales() }
        single<SecureStore> { InMemorySecureStore() }
        single<BrowserLauncher> { NoBrowser }
        single<MapsLauncher> { JvmMapsLauncher() }
        single<TextSharer> { JvmTextSharer() }
        single<PhoneAccountSignIn> { PhoneAccountSignIn.Unavailable }
        single<PasskeyPrompt> { PasskeyPrompt.Unavailable }
        single<UnlockPrompt> { UnlockPrompt.Unavailable }
        single { RecentApps(hidingBlocksScreenshots = false) }
        single { TimeSinceStart { System.nanoTime().nanoseconds } }
        single<NetworkMonitor> { JvmNetworkMonitor() }
        single<AppForeground> { JvmAppForeground() }
        single { OpenSourceLibraries { emptyList() } }
        single { buildAppDatabase(Room.inMemoryDatabaseBuilder<AppDatabase> { AppDatabaseConstructor.initialize() }) }
        single<UploadFileStore> { JvmUploadFileStore(Files.createTempDirectory("nothomealone").resolve("chat-uploads").toFile()) }
        single<PushConnector> { NoPushConnector }
        single<NotificationPermission> { NoNotificationPermission }
        single<FileTransfers> { JvmFileTransfers(get(), Files.createTempDirectory("nothomealone").toFile()) }
        single<LocationSource> { JvmLocationSource }
        single<MovementDetector> { MovementDetector.None }
        single { BatteryLevel { null } }
        single<PhoneLocationMonitor> { JvmPhoneLocationMonitor() }
        single<LocationServiceControl> { JvmLocationServiceControl() }
        single { BackgroundLocationPermission { true } }
        single<PauseEndAlarm> { PauseEndAlarm.None }
        single { SendingWithoutSharing(canSend = true) }
        single<PhoneSetup> { JvmPhoneSetup }
        single { LocationJournal.None }
        single { FamilyMapRenderers(mapLibre = PlainFamilyMap) }
        single<AppInstaller> { NoAppInstaller }
        single { AppUpdateCache(Path(Files.createTempDirectory("nothomealone").resolve("app-updates").toString())) }
    }

/** The desktop JVM installs nothing: it never may, so App updates only explains the setting. */
private object NoAppInstaller : AppInstaller {
    override fun mayInstall() = false

    override fun openInstallSetting() = Unit

    override suspend fun install(apk: Path): InstallOutcome = InstallOutcome.Failed(null)
}

private object NoBrowser : BrowserLauncher {
    override fun openInTab(url: String) = false

    override fun openExternally(url: String) = false
}
