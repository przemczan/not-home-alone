package com.nothomealone.di

import android.content.Context
import android.os.Build
import android.os.SystemClock
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.preferencesDataStoreFile
import androidx.room3.Room
import com.nothomealone.applock.AndroidUnlockPrompt
import com.nothomealone.applock.RecentApps
import com.nothomealone.applock.UnlockPrompt
import com.nothomealone.applock.WindowsInUse
import com.nothomealone.appupdate.AndroidAppInstaller
import com.nothomealone.appupdate.AppInstaller
import com.nothomealone.appupdate.AppUpdateCache
import com.nothomealone.auth.PhoneAccountSignIn
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.auth.passkeys.CredentialManagerPasskeyPrompt
import com.nothomealone.auth.passkeys.PasskeyPrompt
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.data.local.buildAppDatabase
import com.nothomealone.files.AndroidFileTransfers
import com.nothomealone.files.FileTransfers
import com.nothomealone.files.upload.AndroidUploadFileStore
import com.nothomealone.files.upload.UploadFileStore
import com.nothomealone.language.AndroidSystemAppLocales
import com.nothomealone.language.SystemAppLocales
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.MapLibreFamilyMap
import com.nothomealone.location.phone.AndroidBatteryLevel
import com.nothomealone.location.phone.AndroidLocationServiceControl
import com.nothomealone.location.phone.AndroidPauseEndAlarm
import com.nothomealone.location.phone.AndroidPhoneLocationMonitor
import com.nothomealone.location.phone.BackgroundLocationPermission
import com.nothomealone.location.phone.BatteryLevel
import com.nothomealone.location.phone.LocationJournal
import com.nothomealone.location.phone.LocationManagerSource
import com.nothomealone.location.phone.LocationServiceControl
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.LogcatLocationJournal
import com.nothomealone.location.phone.MovementDetector
import com.nothomealone.location.phone.PauseEndAlarm
import com.nothomealone.location.phone.PhoneLocationMonitor
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.location.phone.SignificantMotionDetector
import com.nothomealone.location.phone.hasBackgroundLocationPermission
import com.nothomealone.location.setup.AndroidPhoneSetup
import com.nothomealone.location.setup.PhoneSetup
import com.nothomealone.notifications.push.AndroidNotificationPermission
import com.nothomealone.notifications.push.AndroidPushConnector
import com.nothomealone.notifications.push.NotificationPermission
import com.nothomealone.notifications.push.NotificationPresenter
import com.nothomealone.notifications.push.PushConnector
import com.nothomealone.platform.AndroidAppForeground
import com.nothomealone.platform.AndroidBrowserLauncher
import com.nothomealone.platform.AndroidMapsLauncher
import com.nothomealone.platform.AndroidNetworkMonitor
import com.nothomealone.platform.AndroidSecureStore
import com.nothomealone.platform.AndroidTextSharer
import com.nothomealone.platform.AppForeground
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.platform.SecureStore
import com.nothomealone.platform.ShownActivity
import com.nothomealone.platform.TextSharer
import com.nothomealone.platform.TimeSinceStart
import com.nothomealone.settings.AndroidOpenSourceLibraries
import com.nothomealone.settings.OpenSourceLibraries
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import kotlinx.io.files.Path
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.binds
import org.koin.dsl.module
import java.io.File
import kotlin.time.Duration.Companion.milliseconds

/** Needs the application's [Context], which the app module registers through initKoin's config. */
actual val platformModule: Module =
    module {
        single<HttpClientEngine> { OkHttp.create() }
        single {
            DeviceSettings(PreferenceDataStoreFactory.create { get<Context>().preferencesDataStoreFile("device_settings") })
        }
        // Its own file, kept on sign-out (docs/mobile-app/decisions/0019).
        single {
            DevicePreferences(PreferenceDataStoreFactory.create { get<Context>().preferencesDataStoreFile("device_preferences") })
        }
        single<SystemAppLocales> { AndroidSystemAppLocales(get()) }
        single<SecureStore> { AndroidSecureStore.create(get()) }
        single { ShownActivity() }
        single<BrowserLauncher> { AndroidBrowserLauncher(get(), get()) }
        single<MapsLauncher> { AndroidMapsLauncher(get(), get()) }
        single<TextSharer> { AndroidTextSharer(get(), get()) }
        // The F-Droid build's; the Play build's flavor module replaces it (docs/mobile-app/decisions/0011).
        single<PhoneAccountSignIn> { PhoneAccountSignIn.Unavailable }
        single<PasskeyPrompt> { CredentialManagerPasskeyPrompt(get(), get()) }
        // MainActivity attaches itself to it.
        single { AndroidUnlockPrompt(get(), get()) } bind UnlockPrompt::class
        single { WindowsInUse(get(), get()) }
        single { RecentApps(hidingBlocksScreenshots = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) }
        single { TimeSinceStart { SystemClock.elapsedRealtime().milliseconds } }
        single<NetworkMonitor> { AndroidNetworkMonitor(get()) }
        single<AppForeground> { AndroidAppForeground() }
        single<OpenSourceLibraries> { AndroidOpenSourceLibraries(get()) }
        single {
            val context = get<Context>()
            buildAppDatabase(Room.databaseBuilder<AppDatabase>(context, context.getDatabasePath(DATABASE_FILE).absolutePath))
        }
        single<UploadFileStore> { AndroidUploadFileStore(get()) }
        // A file shared from chat waits in the cache until the next share, or sign-out.
        single { AndroidFileTransfers(get(), get(), get()) } binds arrayOf(FileTransfers::class, SignOutCleaner::class)
        single<PushConnector> { AndroidPushConnector(get()) }
        single<NotificationPermission> { AndroidNotificationPermission(get(), get(), get()) }
        single { NotificationPresenter(get()) }
        // Location sharing (docs/location/android.md). The source and movement detector are the F-Droid
        // build's, which the Play build's flavor module replaces (docs/location/decisions/0003).
        single<LocationSource> { LocationManagerSource(get()) }
        single<MovementDetector> { SignificantMotionDetector(get()) }
        single<BatteryLevel> { AndroidBatteryLevel(get()) }
        single<PhoneLocationMonitor> { AndroidPhoneLocationMonitor(get()) }
        // LocationService tells it when it runs.
        single { AndroidLocationServiceControl(get()) } bind LocationServiceControl::class
        single {
            val context = get<Context>()
            BackgroundLocationPermission { context.hasBackgroundLocationPermission() }
        }
        single<PauseEndAlarm> { AndroidPauseEndAlarm(get()) }
        single { SendingWithoutSharing(canSend = true) }
        // The F-Droid build's, without "Physical activity"; the Play build's flavor module offers it (docs/location/android.md).
        single<PhoneSetup> { AndroidPhoneSetup(get(), get(), get(), offersPhysicalActivity = false) }
        // The measuring build's module, loaded later, replaces it (docs/location/measuring.md).
        single<LocationJournal> { LogcatLocationJournal }
        // MapLibre in both builds; the Play build's flavor module adds Google Maps (docs/location/maps.md#map-libraries).
        single { FamilyMapRenderers(mapLibre = MapLibreFamilyMap) }
        // Its tile requests carry the session, which ends with sign-out.
        single { MapLibreFamilyMap } bind SignOutCleaner::class
        single<AppInstaller> { AndroidAppInstaller(get(), get()) }
        // Downloaded APKs wait in the cache until they are installed (docs/mobile-app/decisions/0026).
        single { AppUpdateCache(Path(File(get<Context>().cacheDir, "app-updates").path)) }
    }

private const val DATABASE_FILE = "nothomealone.db"
