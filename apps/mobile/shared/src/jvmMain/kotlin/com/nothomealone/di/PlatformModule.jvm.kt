package com.nothomealone.di

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import coil3.PlatformContext
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.InMemorySecureStore
import com.nothomealone.platform.SecureStore
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import okio.Path.Companion.toOkioPath
import org.koin.core.module.Module
import org.koin.dsl.module
import java.nio.file.Files

/**
 * The desktop JVM runs the tests only (docs/mobile-app/decisions/0010): settings go to a fresh temporary
 * file, secrets stay in memory, and no browser opens.
 */
actual val platformModule: Module =
    module {
        single<HttpClientEngine> { OkHttp.create() }
        single<PlatformContext> { PlatformContext.INSTANCE }
        single {
            val file = Files.createTempDirectory("nothomealone").resolve("device_settings.preferences_pb")
            DeviceSettings(PreferenceDataStoreFactory.createWithPath { file.toOkioPath() })
        }
        single<SecureStore> { InMemorySecureStore() }
        single<BrowserLauncher> { NoBrowser }
    }

private object NoBrowser : BrowserLauncher {
    override fun openInTab(url: String) = false

    override fun openExternally(url: String) = false
}
