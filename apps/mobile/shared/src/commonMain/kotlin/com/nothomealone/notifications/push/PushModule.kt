package com.nothomealone.notifications.push

import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.di.AppScope
import com.nothomealone.platform.AppForeground
import com.nothomealone.settings.notifications.NotificationsDeviceSection
import org.koin.core.Koin
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.module

/**
 * Push on the phone (docs/notifications/decisions/0008): the registration, the tap waiting for the shell,
 * the in-context ask and Settings › Notifications' section about this phone. The platform module gives the
 * connector and Android's permission.
 */
val pushModule: Module =
    module {
        single<PushApi> { ApiPushApi(get()) }
        single {
            PushRegistrar(
                session = get<AuthRepository>().session,
                api = get(),
                connector = get(),
                permission = get(),
                devicePreferences = get(),
                scope = get<AppScope>(),
            )
        } bind SignOutCleaner::class
        single { NotificationTaps() }
        // Each feature's actions, such as location's "locate now" (docs/notifications/spec.md#push-payload).
        single { PushActions(getAll()) }
        single { NotificationAsk(get(), get(), get()) }
        // Settings › Notifications draws it above quiet hours (design 5.2).
        single { PushDeviceSection(get()) } bind NotificationsDeviceSection::class
    }

/** Starts keeping the registration in step with the session; the app calls it once, after starting Koin. */
fun Koin.startPush() = get<PushRegistrar>().start(get<AppForeground>().inForeground)
