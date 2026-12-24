package com.nothomealone

import coil3.SingletonImageLoader
import coil3.annotation.DelicateCoilApi
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.di.appModule
import com.nothomealone.di.platformModule
import org.koin.core.Koin
import org.koin.core.context.startKoin
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * Starts Koin with the app's real modules for a test that shows the whole [App], and [testModules] over them, such as
 * the server's answers. The test stops it with `stopKoin`.
 */
@OptIn(DelicateCoilApi::class)
fun startAppModules(vararg testModules: Module): Koin {
    // The app sets its own image loader, which Coil refuses once an earlier test's pictures made the default one.
    SingletonImageLoader.reset()
    return startKoin { modules(module { single { testAppInfo } }, platformModule, appModule, *testModules) }.koin
}
