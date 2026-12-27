package com.nothomealone.di

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import androidx.room3.Room
import coil3.PlatformContext
import com.nothomealone.appupdate.AppInstaller
import com.nothomealone.appupdate.AppUpdateCache
import com.nothomealone.appupdate.NoAppInstaller
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.PhoneAccountSignIn
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.auth.passkeys.PasskeyPrompt
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.data.local.buildAppDatabase
import com.nothomealone.files.FileTransfers
import com.nothomealone.files.IosFileTransfers
import com.nothomealone.files.upload.IosUploadFileStore
import com.nothomealone.files.upload.UploadFileStore
import com.nothomealone.language.IosSystemAppLocales
import com.nothomealone.language.SystemAppLocales
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.MapLibreFamilyMap
import com.nothomealone.location.phone.BackgroundLocationPermission
import com.nothomealone.location.phone.BackgroundTime
import com.nothomealone.location.phone.BatteryLevel
import com.nothomealone.location.phone.IosBatteryLevel
import com.nothomealone.location.phone.IosLocationService
import com.nothomealone.location.phone.IosLocationSource
import com.nothomealone.location.phone.IosPauseEndAlarm
import com.nothomealone.location.phone.IosPhoneLocationMonitor
import com.nothomealone.location.phone.LeavingRestDetector
import com.nothomealone.location.phone.LocationJournal
import com.nothomealone.location.phone.LocationServiceControl
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.MovementDetector
import com.nothomealone.location.phone.NsLogLocationJournal
import com.nothomealone.location.phone.OwnReminderSending
import com.nothomealone.location.phone.PauseEndAlarm
import com.nothomealone.location.phone.PhoneLocationMonitor
import com.nothomealone.location.phone.SharingAfterWakeUps
import com.nothomealone.location.phone.SharingResumption
import com.nothomealone.location.phone.SharingSession
import com.nothomealone.location.phone.SharingWakeUps
import com.nothomealone.location.phone.allowsAlways
import com.nothomealone.location.setup.IosPhoneSetup
import com.nothomealone.location.setup.PhoneSetup
import com.nothomealone.notifications.push.NoNotificationPermission
import com.nothomealone.notifications.push.NoPushConnector
import com.nothomealone.notifications.push.NotificationPermission
import com.nothomealone.notifications.push.PushConnector
import com.nothomealone.platform.AppForeground
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.IosAppForeground
import com.nothomealone.platform.IosBrowserLauncher
import com.nothomealone.platform.IosMapsLauncher
import com.nothomealone.platform.IosNetworkMonitor
import com.nothomealone.platform.IosSecureStore
import com.nothomealone.platform.IosTextSharer
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.platform.SecureStore
import com.nothomealone.platform.TextSharer
import com.nothomealone.platform.appDataFolder
import com.nothomealone.settings.OpenSourceLibraries
import com.nothomealone.settings.OpenSourceLibrariesMissing
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.darwin.Darwin
import kotlinx.io.files.Path
import okio.Path.Companion.toPath
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.binds
import org.koin.dsl.module
import platform.CoreLocation.CLLocationManager
import platform.Foundation.NSTemporaryDirectory

/**
 * What is a stand-in, and the Task that replaces each, is in docs/mobile-app/decisions/0033-ios-app.md#stand-ins.
 */
actual val platformModule: Module =
    module {
        // Nothing the server answers is kept on disk, where a sign-out wouldn't clear it.
        single<HttpClientEngine> { Darwin.create { configureSession { setURLCache(null) } } }
        single<SecureStore> { IosSecureStore() }
        single<NetworkMonitor> { IosNetworkMonitor() }
        single<AppForeground>(createdAtStart = true) { IosAppForeground() }
        // Made at start, before the first screen writes the language it shows.
        single(createdAtStart = true) { IosSystemAppLocales() } bind SystemAppLocales::class
        single<PlatformContext> { PlatformContext.INSTANCE }
        single { DeviceSettings(preferencesIn("device_settings")) }
        // Its own file, kept on sign-out (docs/mobile-app/decisions/0019).
        single { DevicePreferences(preferencesIn("device_preferences")) }
        single { buildAppDatabase(Room.databaseBuilder<AppDatabase>("$appDataFolder/nothomealone.db")) }
        single<MapsLauncher> { IosMapsLauncher }
        single<BrowserLauncher> { IosBrowserLauncher(get<AppInfo>().appSignInRedirectUri.substringBefore(':'), get()) }
        single { IosFileTransfers(get(), get<AppScope>()) } binds arrayOf(FileTransfers::class, SignOutCleaner::class)
        single<UploadFileStore> { IosUploadFileStore() }
        single<TextSharer> { IosTextSharer }
        // MapLibre alone, whatever the admin chose for the Play build (docs/location/maps.md#map-libraries).
        single { FamilyMapRenderers(mapLibre = MapLibreFamilyMap) }
        // The map's session ends with sign-out.
        single { MapLibreFamilyMap } bind SignOutCleaner::class

        locationSharing()

        // Not on iOS, or not in this Initiative.
        single<PushConnector> { NoPushConnector }
        single<NotificationPermission> { NoNotificationPermission }
        single<PhoneAccountSignIn> { PhoneAccountSignIn.Unavailable }
        single<PasskeyPrompt> { PasskeyPrompt.Unavailable }
        single<AppInstaller> { NoAppInstaller }
        single { AppUpdateCache(Path(NSTemporaryDirectory(), "app-updates")) }

        // Stand-ins.
        single { OpenSourceLibraries { throw OpenSourceLibrariesMissing("The iOS build lists no libraries yet") } }
    }

/** Sharing this phone's location (docs/mobile-app/decisions/0038). */
private fun Module.locationSharing() {
    single { BackgroundTime(get()) }
    single { SharingWakeUps(get(), get()) }
    single<LocationSource> { IosLocationSource(get(), get(), get(), get()) }
    single<MovementDetector> { LeavingRestDetector(get()) }
    // Both read what only the main thread may, so they are made at start.
    single<BatteryLevel>(createdAtStart = true) { IosBatteryLevel() }
    single<PhoneLocationMonitor>(createdAtStart = true) { IosPhoneLocationMonitor(get()) }
    single<LocationServiceControl> { IosLocationService(get(), get<AppScope>()) { get<SharingSession>() } }
    single { OwnReminderSending(canSend = true) }
    single { BackgroundLocationPermission { CLLocationManager().allowsAlways } }
    single { IosPauseEndAlarm(get(), get()) } bind PauseEndAlarm::class
    single<PhoneSetup> { IosPhoneSetup(get()) }
    single<LocationJournal> { NsLogLocationJournal }
    single {
        val auth = get<AuthRepository>()
        SharingResumption(
            session = auth.session,
            restore = auth::restore,
            service = get(),
            check = get(),
            recheck = get(),
            pauseEnd = get<IosPauseEndAlarm>()::end,
            clock = get(),
        )
    }
    single { SharingAfterWakeUps(get(), get(), get(), get(), get(), get()) }
}

private fun preferencesIn(name: String): DataStore<Preferences> =
    PreferenceDataStoreFactory.createWithPath { "$appDataFolder/$name.preferences_pb".toPath() }
