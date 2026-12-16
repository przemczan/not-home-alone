package com.nothomealone

import com.nothomealone.auth.PhoneAccountSignIn
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * What differs on the F-Droid build: no phone Google account sign-in, as its picker needs Google's non-free
 * libraries (docs/mobile-app/decisions/0011). The platform module has the same default; this says so on purpose.
 */
val flavorModule: Module =
    module {
        single<PhoneAccountSignIn> { PhoneAccountSignIn.Unavailable }
    }
