package com.nothomealone.profile.image

import android.content.Context
import org.koin.core.module.Module
import org.koin.dsl.module

internal actual val profileImageModule: Module =
    module {
        single<PhotoProcessor> { AndroidPhotoProcessor(get<Context>()) }
    }
