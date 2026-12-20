package com.nothomealone

import com.nothomealone.location.phone.LocationJournal
import com.nothomealone.measuring.MeasuringJournal
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * What only the debug build has: the location measuring log (docs/location/measuring.md). Its journal
 * replaces the platform module's, as initKoin loads this module last; it logs to logcat as well.
 */
val buildTypeModule: Module =
    module {
        single { MeasuringJournal(get()) }
        single<LocationJournal> { get<MeasuringJournal>() }
    }
