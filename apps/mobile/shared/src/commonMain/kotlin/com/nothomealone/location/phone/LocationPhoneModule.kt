package com.nothomealone.location.phone

import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.live.LiveEventStream
import com.nothomealone.location.LocationEvents
import com.nothomealone.notifications.push.PushActionHandler
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.module

/**
 * Sharing the phone's location (docs/location/android.md): what starts the `location` service, and a
 * [SharingSession] for each of its runs. The platform module gives the phone's side: the [LocationSource],
 * [MovementDetector], [BatteryLevel], [PhoneLocationMonitor], [LocationServiceControl], [BackgroundLocationPermission],
 * [PauseEndAlarm], [SendingWithoutSharing] and [LocationJournal]. "Locate now" handles its push's action for notifications.
 */
val locationPhoneModule: Module =
    module {
        single { get<AppDatabase>().locationQueueDao() }
        single<LocationPhoneApi> { ApiLocationPhoneApi(get()) }
        single { PositionUploader(get()) }
        single { PhoneStateReporter(get(), get<AuthRepository>().session, get(), get()) }
        single { LiveRequests(get()) }
        single {
            LocateNow(liveRequests = get(), service = get(), background = get(), journal = get(), clock = get())
        } bind PushActionHandler::class
        single { SharingStatus(get(), get(), get<AuthRepository>().session, get()) }
        single { LocationNotice(get(), get()) }
        // Sign-out forgets the pause, with its wake-up.
        single { PauseEnd(get(), get()) } bind SignOutCleaner::class
        single<SharingCheck> { ServerSharingCheck(get(), get(), get(), get(), get()) }
        single { SharingRecheck() }
        single {
            LocationSharingStarter(
                session = get<AuthRepository>().session,
                enabledModules = get(),
                sharingCheck = get(),
                phoneLocation = get(),
                phoneState = get(),
                service = get(),
                networkMonitor = get(),
                foreground = get(),
                pauseEnd = get(),
                queue = get(),
                recheck = get(),
                ownLocationChanged =
                    get<LiveEventStream>().events.filter { it.type == LocationEvents.OWN_LOCATION_CHANGED }.map {},
                clock = get(),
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
                recheck = get(),
                phoneState = get(),
                liveRequests = get(),
                networkMonitor = get(),
                session = get<AuthRepository>().session,
                journal = get(),
                clock = get(),
            )
        }
    }
