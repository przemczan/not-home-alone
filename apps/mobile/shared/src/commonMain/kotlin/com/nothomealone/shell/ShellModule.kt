package com.nothomealone.shell

import com.nothomealone.api.models.SetOwnBarRequest
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.justsayit.ApiJustSayItRepository
import com.nothomealone.justsayit.JustSayItRepository
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.SuggestionSlot
import com.nothomealone.modules.SuggestionSlots
import com.nothomealone.notifications.NotificationsRepository
import com.nothomealone.notifications.UnreadNotificationCount
import com.nothomealone.shell.childsettings.ChildSettingsRouter
import com.nothomealone.shell.confirm.RecentSignIn
import com.nothomealone.shell.confirm.RecentSignInRunner
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.membermap.MemberMapRouter
import com.nothomealone.shell.membermessage.MemberMessageRouter
import com.nothomealone.shell.newevent.NewEventRouter
import com.nothomealone.shell.placepicker.PlacePickerRouter
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.module

/**
 * What the signed-in shell reads: the enabled modules, the member's bar, Profile and Settings, the unread notifications' count, the item actions',
 * place pickers' and persons' screens' routing, and Confirm it's you.
 */
val shellModule: Module =
    module {
        single {
            val scope = this
            EnabledModules(
                queryCache = get(),
                registered = { scope.getAll<ModuleEntry>() },
                fetchModules = {
                    scope
                        .get<SignedInApi>()
                        .api()
                        .listModules()
                        .body()
                        .modules
                },
            )
        }
        single {
            val scope = this
            MemberBar(
                queryCache = get(),
                enabledModules = get(),
                deviceSettings = get(),
                session = get<AuthRepository>().session,
                fetchPicked = {
                    scope
                        .get<SignedInApi>()
                        .api()
                        .getOwnBar()
                        .body()
                        .modules
                        ?.filterNotNull()
                },
                savePicked = { picks ->
                    scope
                        .get<SignedInApi>()
                        .api()
                        .setOwnBar(SetOwnBarRequest(picks))
                        .body()
                        .modules
                },
            )
        } bind SignOutCleaner::class
        single { ItemActionRouter(get(), get()) }
        single { PlacePickerRouter(get()) }
        single { NewEventRouter(get()) }
        single { MemberMessageRouter(get()) }
        single { MemberMapRouter(get()) }
        single { ChildSettingsRouter(get()) }
        single {
            val scope = this
            AccountScreens { scope.getAll<AccountScreenEntry>() }
        }
        single {
            val scope = this
            SuggestionSlots { scope.getAll<SuggestionSlot>() }
        }
        single<JustSayItRepository> { ApiJustSayItRepository(get(), get()) }
        single { NotificationsRepository(get(), get()) } bind UnreadNotificationCount::class
        single { RecentSignIn(get(), get<AuthRepository>().session, get(), get()) } bind RecentSignInRunner::class
    }
