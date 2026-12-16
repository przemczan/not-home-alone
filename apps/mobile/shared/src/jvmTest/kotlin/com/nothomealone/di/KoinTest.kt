package com.nothomealone.di

import androidx.datastore.core.DataStore
import androidx.lifecycle.SavedStateHandle
import com.nothomealone.platform.AppInfo
import io.ktor.client.HttpClientConfig
import org.koin.core.annotation.KoinExperimentalAPI
import org.koin.dsl.module
import org.koin.test.verify.verify
import kotlin.test.Test

@OptIn(KoinExperimentalAPI::class)
class KoinTest {
    @Test
    fun everyDefinitionResolves() {
        // AppInfo comes from the app module's build (initKoin), SavedStateHandle from the ViewModel's owner,
        // DataStore is made inside its definition; the others are constructor defaults or lambdas.
        module { includes(platformModule, appModule) }.verify(
            extraTypes =
                listOf(
                    AppInfo::class,
                    SavedStateHandle::class,
                    DataStore::class,
                    HttpClientConfig::class,
                    Int::class,
                    Boolean::class,
                    // AuthRepository's cleaners and counters, read from the scope when the session ends.
                    Function0::class,
                ),
        )
    }
}
