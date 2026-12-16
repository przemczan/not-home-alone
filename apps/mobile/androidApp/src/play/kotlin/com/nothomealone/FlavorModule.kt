package com.nothomealone

import com.nothomealone.auth.GooglePhoneAccountSignIn
import com.nothomealone.auth.PhoneAccountSignIn
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * What only the Play build has: the phone's Google account picker (docs/mobile-app/decisions/0011). It
 * replaces the platform module's PhoneAccountSignIn, as initKoin loads it last.
 */
val flavorModule: Module =
    module {
        single<PhoneAccountSignIn> { GooglePhoneAccountSignIn(get(), BuildConfig.GOOGLE_SERVER_CLIENT_ID) }
    }
