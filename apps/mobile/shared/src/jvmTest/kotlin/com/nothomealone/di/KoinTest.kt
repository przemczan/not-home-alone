package com.nothomealone.di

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
        // AppInfo comes from the app module's build (initKoin); the others are constructor defaults.
        module { includes(platformModule, appModule) }.verify(
            extraTypes = listOf(AppInfo::class, HttpClientConfig::class, Int::class, Boolean::class),
        )
    }
}
