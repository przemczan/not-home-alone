package com.nothomealone.shell

import com.nothomealone.data.api.SignedInApi
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.placeholderModules
import com.nothomealone.notifications.NotificationsRepository
import com.nothomealone.notifications.UnreadNotificationCount
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.module

/** What the signed-in shell reads: the enabled modules, Profile and Settings, the bell's count, and the placeholders. */
val shellModule: Module =
    module {
        includes(placeholderModules, placeholderAccountScreens)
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
            AccountScreens { scope.getAll<AccountScreenEntry>() }
        }
        single { NotificationsRepository(get(), get()) } bind UnreadNotificationCount::class
    }
