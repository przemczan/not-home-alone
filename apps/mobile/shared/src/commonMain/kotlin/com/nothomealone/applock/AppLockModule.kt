package com.nothomealone.applock

import com.nothomealone.auth.AuthRepository
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.di.AppScope
import com.nothomealone.notifications.push.NotificationTaps
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.koin.core.module.Module
import org.koin.dsl.module

/** The app lock (docs/mobile-app/decisions/0043); the platform module brings its [UnlockPrompt] and clock. */
val appLockModule: Module =
    module {
        single { AppTrips() }
        single {
            val shareInbox = get<ShareInbox>()
            val notificationTaps = get<NotificationTaps>()
            AppLock(
                deviceSettings = get(),
                prompt = get(),
                trips = get(),
                foreground = get(),
                session = get<AuthRepository>().session,
                timeSinceStart = get(),
                scope = CoroutineScope(get<AppScope>().coroutineContext + Dispatchers.Main.immediate),
                dropWaiting = {
                    shareInbox.settle()
                    notificationTaps.drop()
                },
            )
        }
    }
