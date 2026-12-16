package com.nothomealone.profile.image

import org.koin.core.module.Module
import org.koin.dsl.module

internal actual val profileImageModule: Module =
    module {
        single<PhotoProcessor> { JvmPhotoProcessor() }
    }
