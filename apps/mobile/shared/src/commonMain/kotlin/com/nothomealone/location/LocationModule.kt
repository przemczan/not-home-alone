package com.nothomealone.location

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraphBuilder
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.location.checkin.CheckInViewModel
import com.nothomealone.location.connections.ChildConnections
import com.nothomealone.location.connections.ConnectionsChoiceViewModel
import com.nothomealone.location.data.ApiConnectionsChoiceRepository
import com.nothomealone.location.data.ApiLocationRepository
import com.nothomealone.location.data.ApiRemindersRepository
import com.nothomealone.location.data.ConnectionsChoiceRepository
import com.nothomealone.location.data.LocationQueries
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MapWatching
import com.nothomealone.location.data.OwnLocationBlock
import com.nothomealone.location.data.RemindersRepository
import com.nothomealone.location.phone.LocationSharingStarter
import com.nothomealone.location.phone.ownPosition
import com.nothomealone.location.places.AddPlaceViewModel
import com.nothomealone.location.places.LocationPlacePicker
import com.nothomealone.location.places.NewPlaceFrom
import com.nothomealone.location.places.PlaceFormViewModel
import com.nothomealone.location.places.PlaceViewModel
import com.nothomealone.location.places.PlacesViewModel
import com.nothomealone.location.reminders.RemindAtPlaceAction
import com.nothomealone.location.reminders.ReminderFamily
import com.nothomealone.location.reminders.RemindersViewModel
import com.nothomealone.location.reminders.needsOwnLocation
import com.nothomealone.location.reminders.reminderFamily
import com.nothomealone.location.setup.LocationSetupViewModel
import com.nothomealone.location.setup.OwnRemindersSwitchedOn
import com.nothomealone.location.setup.SetupPurpose
import com.nothomealone.location.setup.SetupUse
import com.nothomealone.location.setup.SharingMayStopViewModel
import com.nothomealone.location.setup.SharingSwitchedOn
import com.nothomealone.location.setup.StepsBeforeOwnReminders
import com.nothomealone.location.setup.StepsBeforeSharing
import com.nothomealone.location.setup.StepsOnFirstOpen
import com.nothomealone.location.setup.childWithoutControl
import com.nothomealone.location.setup.phoneShouldSendForAnyUse
import com.nothomealone.location.setup.sharingFromThisPhone
import com.nothomealone.location.sharing.LocationSharingViewModel
import com.nothomealone.location.sharing.SharingSwitchedOff
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.location.sharing.YourSharingSources
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.turnon.TurnOnModels
import com.nothomealone.location.turnon.TurnOnViewModel
import com.nothomealone.location.turnon.toldWhileOn
import com.nothomealone.location.ui.history.LocationHistoryViewModel
import com.nothomealone.location.ui.map.LocationMapViewModel
import com.nothomealone.location.ui.today.CheckInTodayAdding
import com.nothomealone.location.ui.today.LocationTodaySection
import com.nothomealone.location.ui.today.LocationTodayViewModel
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ChildSettingsSlot
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ItemActionSlot
import com.nothomealone.modules.MemberMapSlot
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodaySection
import com.nothomealone.notifications.push.PushRegistrar
import com.nothomealone.notifications.push.PushState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.location_name
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.time.nowEachMinute
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import org.koin.compose.koinInject
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.core.scope.Scope
import org.koin.dsl.bind
import org.koin.dsl.module

/** Location's live event types (packages/contracts/src/location/events.ts). */
object LocationEvents {
    const val MEMBER_SHOWN = "location.member-shown"
    const val MEMBER_HIDDEN = "location.member-hidden"
    const val POSITION_CHANGED = "location.position-changed"
    const val PLACE_CHANGED = "location.place-changed"
    const val PLACE_DELETED = "location.place-deleted"
    const val MAP_CHANGED = "location.map-changed"
    const val REMINDERS_CHANGED = "location.reminders-changed"

    /** The member's own switch, people, temporary shares or choice about integrations changed, on any device. */
    const val OWN_LOCATION_CHANGED = "location.own-location-changed"
}

/**
 * Location in the shell (design 1): its tab, its screens, who is where and Check in on Today, the picker of the
 * family's places it offers other modules' forms, "Remind me at a place" on their items, and what each live event loads again, as the web's
 * location-surface.tsx maps them. A member's event is about one member, whose position or whose state shown to the
 * caller changed: the map's list and every history, as the app's invalidations are by event type. A place's event
 * loads the places again, the caller's alerts (a deleted place's go with it) and the map's list, whose lines name the
 * places, and what connections are told. The caller's reminders load again with their own event, and as a
 * place or whom they are shown changes, since either may stop one working. The map's event, as an admin changes its
 * source or its map file is made, loads the map's description again,
 * in every look.
 */
class LocationModuleEntry(
    remindAtPlace: RemindAtPlaceAction,
) : ModuleEntry {
    override val key: String = ModuleKeys.LOCATION

    override val tab: ModuleTab = ModuleTab(Res.string.location_name, Res.drawable.ic_map_pin, order = 7)

    override val rootRoute: Any = LocationRoute

    /** From More, Today or a link to `/location`, Location always opens on its Map, whatever tab was left (design 2). */
    override val opensAfresh: Boolean = true

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = locationGraph(navigator)

    override val todaySection: TodaySection = LocationTodaySection

    override val todayAdding: TodayAdding = CheckInTodayAdding

    /** The family's places, for another module's form, such as a Calendar event's place. */
    override val placePicker: PlacePickerSlot = LocationPlacePicker

    override val itemAction: ItemActionSlot = remindAtPlace

    /** Someone who may be seen on the family map, for another module's screen of them, such as an admin's. */
    override val memberMap: MemberMapSlot =
        object : MemberMapSlot {
            override val needs: ModulePermission = ModulePermission.View

            @Composable
            override fun routeOf(memberId: String): Any? {
                val repository = koinInject<LocationRepository>()
                val members by repository.membersOnMap.collectAsStateWithLifecycle(LoadState.Loading)
                val shown = (members as? LoadState.Content)?.data.orEmpty()
                // Never the caller, who has a dot of their own and no screen.
                return LocationMemberRoute(memberId).takeIf { shown.any { it.member.id == memberId && !it.isYou } }
            }
        }

    /** Whether connections may know which places a Child without control is at. */
    override val childSettings: ChildSettingsSlot = ChildConnections

    override val invalidations: Map<String, Set<String>> =
        mapOf(LocationEvents.POSITION_CHANGED to setOf(LocationQueries.MEMBERS, LocationQueries.HISTORY)) +
            listOf(LocationEvents.MEMBER_SHOWN, LocationEvents.MEMBER_HIDDEN).associateWith {
                setOf(LocationQueries.MEMBERS, LocationQueries.HISTORY, LocationQueries.REMINDERS)
            } +
            listOf(LocationEvents.PLACE_CHANGED, LocationEvents.PLACE_DELETED).associateWith {
                setOf(
                    LocationQueries.PLACES,
                    LocationQueries.PLACE_ALERTS,
                    LocationQueries.MEMBERS,
                    LocationQueries.CONNECTIONS_CHOICE,
                    LocationQueries.REMINDERS,
                )
            } +
            mapOf(
                LocationEvents.MAP_CHANGED to setOf(LocationQueries.MAP),
                LocationEvents.REMINDERS_CHANGED to setOf(LocationQueries.REMINDERS),
                LocationEvents.OWN_LOCATION_CHANGED to
                    setOf(LocationQueries.SHARING, LocationQueries.CONNECTIONS_CHOICE, LocationQueries.MEMBERS),
                // A Parent's change, a connection added and control passing are each told in a notification.
                LiveProtocol.NOTIFICATIONS_CHANGED to setOf(LocationQueries.CONNECTIONS_CHOICE),
                LiveProtocol.MODULE_SWITCHED to setOf(LocationQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(LocationQueries.ROOT),
            )

    override val liveEvents: Set<String> = invalidations.keys - LiveProtocol.platformEvents.toSet()

    /**
     * `/location/members/<id>/history` opens the member's history; `/location/places/<id>` the place,
     * as an arrive or leave alert opens it, and `/location/sharing` the map with Your location open, as the
     * ongoing notification opens it; `/location/reminders` the member's own reminders, and `/location/reminders/<id>` with
     * that one open, as its notification opens it; `/location`, with or without a member, and the admins' settings open the map.
     */
    override fun routeForLink(link: AppLink): Any? {
        val segments = link.segmentsAfter(webPath)
        return when {
            segments == listOf(SHARING_PATH) -> LocationSharingRoute
            segments == listOf(REMINDERS_PATH) -> LocationRemindersRoute
            segments.size == 2 && segments[0] == REMINDERS_PATH -> LocationReminderRoute(segments[1])
            segments.size == 2 && segments[0] == PLACES_PATH -> LocationPlaceRoute(segments[1])
            segments.size == 3 && segments[0] == MEMBERS_PATH && segments[2] == HISTORY_PATH -> LocationHistoryRoute(segments[1])
            else -> null
        }
    }

    private companion object {
        const val SHARING_PATH = "sharing"
        const val REMINDERS_PATH = "reminders"
        const val PLACES_PATH = "places"
        const val MEMBERS_PATH = "members"
        const val HISTORY_PATH = "history"
    }
}

val locationModule: Module =
    module {
        single { RemindAtPlaceAction(repository = get(), family = reminderFamilyFrom(this), sending = get(), phone = get(), clock = get()) }
        single { LocationModuleEntry(get()) } bind ModuleEntry::class
        single<LocationRepository> {
            ApiLocationRepository(get(), get(), get(), get<AuthRepository>().session, get()) {
                get<LocationSharingStarter>().privateUseChanged()
            }
        }
        single<ConnectionsChoiceRepository> {
            ApiConnectionsChoiceRepository(get(), get(), get<LocationSharingStarter>()::privateUseChanged)
        }
        single<RemindersRepository> { ApiRemindersRepository(get(), get(), get<LocationSharingStarter>()::privateUseChanged) }
        // Sends in the app's scope, so the empty list a closing map sends still goes.
        single { MapWatching(get(), get<AppScope>()) }
        // Your own dot follows the phone's own position, read here and never sent (design 1.5).
        viewModel {
            LocationMapViewModel(
                repository = get(),
                watching = get(),
                phonePosition = ownPosition(get(), get()),
                permission = get<EnabledModules>().permissionOnceKnown(ModuleKeys.LOCATION),
                clock = get(),
            )
        }
        viewModel { LocationTodayViewModel(get(), get()) }
        // What connections know: the caller's own choice, or with a Child's id a Parent's for them.
        viewModel { params ->
            val childId = params.getOrNull<String>()
            ConnectionsChoiceViewModel(
                repository = get(),
                childId = childId,
                onRefused = { if (childId == null) get<LocationRepository>().refreshSharing() },
            )
        }
        // Check in, from the map or Today: posting to the family chat too is offered only with edit on it.
        viewModel {
            CheckInViewModel(
                repository = get(),
                members = get(),
                session = get<AuthRepository>().session,
                locationPermission = get<EnabledModules>().permissionOnceKnown(ModuleKeys.LOCATION),
                chatPermission = get<EnabledModules>().permissionOnceKnown(ModuleKeys.CHAT),
                mayTurnOn =
                    get<RemindersRepository>().reminders.map { reminders ->
                        (reminders as? LoadState.Content)?.data?.ownLocation?.blockedBy != OwnLocationBlock.SharedDevice
                    },
                source = get(),
                clock = get(),
            )
        }
        // A member's history, by the route's member id, on the phone's clock.
        viewModel { params ->
            LocationHistoryViewModel(params.get(), get(), get(), get<AuthRepository>().session, get(), deviceTimeZone())
        }
        viewModel {
            PlacesViewModel(
                repository = get(),
                membersRepository = get(),
                connections = get(),
                session = get<AuthRepository>().session,
                permission = get<EnabledModules>().permissionOnceKnown(ModuleKeys.LOCATION),
            )
        }
        // A place, by the route's place id.
        viewModel { params ->
            PlaceViewModel(
                placeId = params.get(),
                repository = get(),
                membersRepository = get(),
                session = get<AuthRepository>().session,
                permission = get<EnabledModules>().permissionOnceKnown(ModuleKeys.LOCATION),
            )
        }
        // New place without a place id, from where the route says it starts; Edit place with the route's id.
        viewModel { params ->
            PlaceFormViewModel(
                placeId = params.getOrNull<String>(),
                repository = get(),
                connections = get(),
                session = get<AuthRepository>().session,
                from = params.getOrNull<NewPlaceFrom>() ?: NewPlaceFrom(),
                startsTicked = params.getOrNull<Boolean>() ?: false,
            )
        }
        viewModel {
            RemindersViewModel(
                repository = get(),
                locationRepository = get(),
                family = reminderFamilyFrom(this),
                sending = get(),
                phone = get(),
            )
        }
        // The search for a place to add.
        viewModel { AddPlaceViewModel(get()) }
        viewModel {
            LocationSharingViewModel(
                repository = get(),
                members = get(),
                session = get<AuthRepository>().session,
                permission = get<EnabledModules>().permissionOnceKnown(ModuleKeys.LOCATION),
                clock = get(),
                timeZone = deviceTimeZone(),
                // The check it makes starts the phone's sending only where the phone allows it.
                turnedOnAgain = { get<LocationSharingStarter>().turnedOn(phoneSends = false) },
                switchedOff = get(),
            )
        }
        // Sharing went on: the permission set-up first while the phone needs any step, else it starts at once.
        single<SharingSwitchedOn> { StepsBeforeSharing(get(), get<LocationSharingStarter>()::switchedOn) }
        // A pause or a stop saved there stops the phone's sharing at once, and a pause starts it again when it ends.
        single {
            val starter = get<LocationSharingStarter>()
            SharingSwitchedOff { pausedUntil -> starter.switchedOff(pausedUntil) }
        }
        // The same once the member's own reminders may use their location, which starts sending for them alone.
        single<OwnRemindersSwitchedOn> { StepsBeforeOwnReminders(get(), get<LocationSharingStarter>()::startForPrivateUse) }
        // The steps, by the route's purpose. Only those for sharing end a pause, as only its switch does.
        viewModel { params ->
            val purpose = params.get<SetupPurpose>()
            val turnOnFor = params.getOrNull<TurnOnFor>()
            val starter = get<LocationSharingStarter>()
            LocationSetupViewModel(
                phone = get(),
                purpose = purpose,
                startSending = { phoneSends ->
                    when (purpose.use) {
                        SetupUse.Sharing -> starter.switchedOn()
                        SetupUse.EveryUse -> starter.turnedOn(phoneSends)
                        SetupUse.OwnReminders, SetupUse.Connections -> starter.startForPrivateUse()
                    }
                },
                saveYes = {
                    if (purpose.use == SetupUse.Connections) {
                        get<ConnectionsChoiceRepository>().setMayKnow(true)
                    } else {
                        get<RemindersRepository>().useOwnLocation(true)
                    }
                },
                childWithoutControl = childWithoutControl(get<AuthRepository>().session, get<LocationRepository>().sharing),
                connections =
                    if (purpose.use == SetupUse.Connections) {
                        get<ConnectionsChoiceRepository>().choice().map { (it as? LoadState.Content)?.data }
                    } else {
                        flowOf(null)
                    },
                askTurnOn = turnOnFor?.let { asked -> { scope -> turnOnModelsFrom(this).modelIn(scope).apply { ask(asked) } } },
            )
        }
        viewModel { TurnOnViewModel(turnOnModelsFrom(this), phone = get(), turnedOn = get<LocationSharingStarter>()::turnedOn) }
        // "Sharing may stop" names what is missing only while this phone should send.
        viewModel {
            SharingMayStopViewModel(
                phone = get(),
                shouldSend =
                    combine(phoneShouldShareFrom(this), phoneShouldSendForAnyUseFrom(this)) { shares, sends -> shares || sends },
                phoneLocation = get(),
            )
        }
        single {
            val session = get<AuthRepository>().session
            StepsOnFirstOpen(
                phone = get(),
                session = session,
                childShares =
                    combine(childWithoutControl(session, get<LocationRepository>().sharing), phoneShouldShareFrom(this)) { child, shares ->
                        child && shares
                    },
                sendsForConnections = sendsForConnectionsFrom(this),
                sendsForAnyUse = phoneShouldSendForAnyUseFrom(this),
            )
        }
    }

/** Whom and where the member's reminders can be about, for their screen and for "Remind me at a place". */
private fun reminderFamilyFrom(scope: Scope): Flow<ReminderFamily> =
    with(scope) {
        reminderFamily(
            repository = get(),
            membersRepository = get(),
            session = get<AuthRepository>().session,
            permission = get<EnabledModules>().permissionOnceKnown(ModuleKeys.LOCATION),
            yourLocation = yourSharingFrom(this),
        )
    }

/** The member's own sharing, followed as it changes and as a pause or a temporary share ends. */
private fun yourSharingFrom(scope: Scope): Flow<LoadState<YourSharing>> =
    with(scope) {
        val sources =
            combine(
                get<LocationRepository>().sharing,
                get<MembersRepository>().members,
                get<AuthRepository>().session,
                get<EnabledModules>().permissionOnceKnown(ModuleKeys.LOCATION),
                ::YourSharingSources,
            )
        combine(sources, nowEachMinute(get())) { loaded, now -> loaded.yourSharing(now) }
    }

/** What turning location on reads about the member: their sharing, and what else needs their location. */
private fun turnOnModelsFrom(scope: Scope): TurnOnModels =
    with(scope) {
        val session = get<AuthRepository>().session
        TurnOnModels(
            repository = get(),
            sharing = yourSharingFrom(this),
            reminders = remindersNeedingLocationFrom(this),
            integrations = get<ConnectionsChoiceRepository>().choice().map { (it as? LoadState.Content)?.data },
        )
    }

/** How many reminders about the member need their location; 0 until that is known. */
private fun remindersNeedingLocationFrom(scope: Scope): Flow<Int> =
    with(scope) {
        combine(get<RemindersRepository>().reminders, get<AuthRepository>().session) { reminders, session ->
            val meId = (session as? SessionState.SignedIn)?.member?.id
            (reminders as? LoadState.Content)
                ?.data
                ?.reminders
                .orEmpty()
                .count { it.memberId == meId && it.needsOwnLocation }
        }
    }

/**
 * Whether the member's yes to connections covers this phone sending without sharing: only with edit, and on no shared
 * device. Never with the one location switch, which decides for every use ([phoneShouldSendForAnyUseFrom]).
 */
@OptIn(ExperimentalCoroutinesApi::class)
private fun sendsForConnectionsFrom(scope: Scope): Flow<Boolean> =
    with(scope) {
        sharingFromThisPhoneFrom(this)
            .map { it != null && !it.hasSwitch }
            .distinctUntilChanged()
            .flatMapLatest { maySend ->
                if (maySend) {
                    get<ConnectionsChoiceRepository>().choice().map { (it as? LoadState.Content)?.data?.goesOnWithoutSharing == true }
                } else {
                    flowOf(false)
                }
            }
    }

/** Whether this phone should send because someone sees the member, a Child without control among them. */
private fun phoneShouldShareFrom(scope: Scope): Flow<Boolean> =
    sharingFromThisPhoneFrom(scope).map { it?.on == true }.distinctUntilChanged()

/** The same for anything the one location switch covers; false without it. */
private fun phoneShouldSendForAnyUseFrom(scope: Scope): Flow<Boolean> =
    with(scope) {
        phoneShouldSendForAnyUse(
            sharing = sharingFromThisPhoneFrom(this),
            otherUses =
                combine(remindersNeedingLocationFrom(this), get<ConnectionsChoiceRepository>().choice()) { reminders, choice ->
                    reminders > 0 || (choice as? LoadState.Content)?.data?.toldWhileOn(someoneSees = false) == true
                },
        )
    }

private fun sharingFromThisPhoneFrom(scope: Scope): Flow<YourSharing?> =
    with(scope) {
        sharingFromThisPhone(
            settings = get<LocationRepository>().sharing,
            members = get<MembersRepository>().members,
            session = get<AuthRepository>().session,
            permission = get<EnabledModules>().permissionOf(ModuleKeys.LOCATION),
            sharedDevice = get<PushRegistrar>().state.map { it == PushState.SharedDevice },
            now = nowEachMinute(get()),
        )
    }
