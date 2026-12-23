package com.nothomealone.shell

import com.nothomealone.auth.AuthRepository
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.placeholderModules
import com.nothomealone.notifications.NotificationsRepository
import com.nothomealone.notifications.UnreadNotificationCount
import com.nothomealone.shell.confirm.RecentSignIn
import com.nothomealone.shell.confirm.RecentSignInRunner
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.membermap.MemberMapRouter
import com.nothomealone.shell.membermessage.MemberMessageRouter
import com.nothomealone.shell.placepicker.PlacePickerRouter
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.module

/**
 * What the signed-in shell reads: the enabled modules, Profile and Settings, the bell's count, the modules'
 * placeholders, the item actions', place pickers' and persons' screens' routing, and Confirm it's you.
 */
val shellModule: Module =
    module {
        includes(placeholderModules)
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
        single { ItemActionRouter(get(), get()) }
        single { PlacePickerRouter(get()) }
        single { MemberMessageRouter(get()) }
        single { MemberMapRouter(get()) }
        single {
            val scope = this
            AccountScreens { scope.getAll<AccountScreenEntry>() }
        }
        single { NotificationsRepository(get(), get()) } bind UnreadNotificationCount::class
        single { RecentSignIn(get(), get<AuthRepository>().session, get(), get()) } bind RecentSignInRunner::class
    }
