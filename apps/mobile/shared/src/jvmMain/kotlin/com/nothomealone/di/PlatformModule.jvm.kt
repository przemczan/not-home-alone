package com.nothomealone.di

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room3.Room
import coil3.PlatformContext
import com.nothomealone.auth.PhoneAccountSignIn
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.data.local.AppDatabaseConstructor
import com.nothomealone.data.local.buildAppDatabase
import com.nothomealone.language.SystemAppLocales
import com.nothomealone.platform.AppForeground
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.InMemorySecureStore
import com.nothomealone.platform.JvmAppForeground
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.platform.JvmSystemAppLocales
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.platform.SecureStore
import com.nothomealone.settings.OpenSourceLibraries
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import okio.Path.Companion.toOkioPath
import org.koin.core.module.Module
import org.koin.dsl.module
import java.nio.file.Files

/**
 * The desktop JVM runs the tests only (docs/mobile-app/decisions/0010): settings go to a fresh temporary
 * file, secrets and the database stay in memory, no browser or account picker opens, the app is online and in the
 * foreground, and it ships no libraries to list.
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
        single<PhoneAccountSignIn> { PhoneAccountSignIn.Unavailable }
        single<NetworkMonitor> { JvmNetworkMonitor() }
        single<AppForeground> { JvmAppForeground() }
        single { OpenSourceLibraries { emptyList() } }
        single { buildAppDatabase(Room.inMemoryDatabaseBuilder<AppDatabase> { AppDatabaseConstructor.initialize() }) }
    }

private object NoBrowser : BrowserLauncher {
    override fun openInTab(url: String) = false

    override fun openExternally(url: String) = false
}
