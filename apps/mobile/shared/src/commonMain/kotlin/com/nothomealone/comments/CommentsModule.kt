package com.nothomealone.comments

import com.nothomealone.auth.AuthRepository
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.module

/** The comments thread every module with comments pushes, by the [CommentsSource] it gives. */
val commentsModule: Module =
    module {
        viewModel { params -> CommentsViewModel(params.get(), get(), get<AuthRepository>().session) }
    }
