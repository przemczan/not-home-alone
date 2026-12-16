package com.nothomealone.di

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.preferencesDataStoreFile
import com.nothomealone.platform.AndroidBrowserLauncher
import com.nothomealone.platform.AndroidSecureStore
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.SecureStore
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.module

/** Needs the application's [Context], which the app module registers through initKoin's config. */
actual val platformModule: Module =
    module {
        single<HttpClientEngine> { OkHttp.create() }
        single {
            DeviceSettings(PreferenceDataStoreFactory.create { get<Context>().preferencesDataStoreFile("device_settings") })
        }
        single<SecureStore> { AndroidSecureStore.create(get()) }
        single { AndroidBrowserLauncher(get()) } bind BrowserLauncher::class
    }
