package com.nothomealone.files

import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.di.AppScope
import com.nothomealone.files.upload.TusUploadQueue
import com.nothomealone.files.upload.UploadQueue
import org.koin.core.module.Module
import org.koin.dsl.binds
import org.koin.dsl.module

/** The files the modules send; the platform module gives the phone's own parts ([FileTransfers] and the file store). */
val filesModule: Module =
    module {
        single { get<AppDatabase>().uploadResumeDao() }
        // The app's root runs it (App.kt); signing out cancels the uploads and deletes their rows and copies.
        single {
            TusUploadQueue(
                tusClient = get(),
                fileStore = get(),
                dao = get(),
                networkMonitor = get(),
                session = get<AuthRepository>().session,
                scope = get<AppScope>(),
                clock = get(),
            )
        } binds arrayOf(UploadQueue::class, SignOutCleaner::class)
    }
