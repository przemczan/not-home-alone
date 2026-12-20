package com.nothomealone.location.phone

import com.nothomealone.auth.AuthRepository
import com.nothomealone.data.local.AppDatabase
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * Sharing the phone's location (docs/location/android.md): what starts the `location` service, and a
 * [SharingSession] for each of its runs. The platform module gives the phone's side: the [LocationSource],
 * [MovementDetector], [BatteryLevel], [PhoneLocationMonitor], [LocationServiceControl] and [LocationJournal].
 */
val locationPhoneModule: Module =
    module {
        single { get<AppDatabase>().locationQueueDao() }
        single<LocationPhoneApi> { ApiLocationPhoneApi(get()) }
        single { PositionUploader(get()) }
        single { PhoneStateReporter(get(), get<AuthRepository>().session, get(), get()) }
        single { LiveRequests(get()) }
        single { SharingStatus(get(), get(), get<AuthRepository>().session, get()) }
        single { LocationNotice(get(), get()) }
        single<SharingCheck> { ServerSharingCheck(get(), get()) }
        single {
            LocationSharingStarter(
                session = get<AuthRepository>().session,
                enabledModules = get(),
                sharingCheck = get(),
                phoneLocation = get(),
                phoneState = get(),
                service = get(),
                networkMonitor = get(),
            )
        }
        factory {
            SharingSession(
                source = get(),
                movement = get(),
                battery = get(),
                phoneLocation = get(),
                queue = get(),
                uploader = get(),
                sharingCheck = get(),
                phoneState = get(),
                liveRequests = get(),
                networkMonitor = get(),
                session = get<AuthRepository>().session,
                journal = get(),
                clock = get(),
            )
        }
    }
