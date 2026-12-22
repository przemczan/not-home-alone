package com.nothomealone.modules

import com.nothomealone.api.models.ListModules200ResponseModulesInner
import com.nothomealone.api.models.ListModules200ResponseModulesInner.Permission
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.shell.replacingPlaceholders
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map

/**
 * The modules the shell shows (docs/mobile-app/decisions/0013): the registered [ModuleEntry]s whose module
 * is on with a permission other than none, as `GET /api/v1/modules` says. It loads through the QueryCache
 * under [ModuleQueries.ENABLED], so a `module-switched` or `permissions-changed` event loads it again and
 * the bar changes at once.
 */
class EnabledModules(
    private val queryCache: QueryCache,
    /** Every registered entry, read when first shown, placeholders among them. */
    registered: () -> List<ModuleEntry>,
    private val fetchModules: suspend () -> List<ListModules200ResponseModulesInner>,
) {
    /** One entry per module key: a module's own entry replaces its placeholder. */
    val registered: List<ModuleEntry> by lazy { replacingPlaceholders(registered(), ModuleEntry::key) }

    // The flows below are made once, so a screen collecting one again on recomposition doesn't start a
    // new collection, which would load again after an error each time.

    /** Every module the server lists, with whether the member may open it, as loaded, or why they couldn't be. */
    private val loaded: Flow<LoadState<Map<String, ModuleAccess>>> =
        queryCache.observe(ModuleQueries.ENABLED) { moduleAccessByKey(fetchModules()) }

    /**
     * Whether the member may open each module the server lists, by key; null until loaded, and the last loaded
     * while a reload fails. A module it doesn't list is [ModuleAccess.NotAvailable].
     */
    val access: Flow<Map<String, ModuleAccess>?> =
        loaded
            .map { state -> (state as? LoadState.Content)?.data }
            .distinctUntilChanged()

    /** The keys of the enabled modules as loaded, or why they couldn't be. */
    val keys: Flow<LoadState<Set<String>>> =
        loaded.map { state ->
            when (state) {
                is LoadState.Content -> LoadState.Content(openKeys(state.data), state.loadedAt, state.staleError)
                is LoadState.Error -> state
                LoadState.Loading -> LoadState.Loading
            }
        }

    /** Loads the modules again, as "Try again" does where they couldn't be loaded. */
    suspend fun refresh() = queryCache.refresh(ModuleQueries.ENABLED)

    /** Whether the member may open the module of [key], null until loaded; the last loaded while a reload fails. */
    fun accessOf(key: String): Flow<ModuleAccess?> =
        access
            .map { modules -> modules?.let { it[key] ?: ModuleAccess.NotAvailable } }
            .distinctUntilChanged()

    /**
     * The member's permission on the module of [key], null until loaded or while it is off; the last loaded
     * one while a reload fails. A module's screens hide what changes anything without [ModulePermission.Edit].
     */
    fun permissionOf(key: String): Flow<ModulePermission?> =
        access
            .map { modules -> (modules?.get(key) as? ModuleAccess.Open)?.permission }
            .distinctUntilChanged()

    /**
     * The enabled modules' entries, in registration order; none until the modules have loaded once, and
     * the last loaded ones while a reload fails.
     */
    val entries: Flow<List<ModuleEntry>> =
        access
            .map { modules -> modules?.let(::openKeys).orEmpty() }
            .distinctUntilChanged()
            .map { enabled -> this.registered.filter { it.key in enabled } }
}

/** What the member may do in an enabled module: see it, or change it too. */
enum class ModulePermission { View, Edit }

/** Whether [this] is [needed] or more: edit includes view. */
fun ModulePermission.covers(needed: ModulePermission): Boolean = this >= needed

/** Whether the member may open a module, or why not, as the web's `moduleAccess` says. */
sealed interface ModuleAccess {
    /** On, with a permission other than none. */
    data class Open(
        val permission: ModulePermission,
    ) : ModuleAccess

    /** Switched off for everyone; it opens again once switched back on. */
    data object SwitchedOff : ModuleAccess

    /** None for the member, which hides the module as if it didn't exist and says nothing of its switch. */
    data object NotAvailable : ModuleAccess
}

/** The keys of the modules that are on with a permission other than none. */
fun enabledModuleKeys(modules: List<ListModules200ResponseModulesInner>): Set<String> = openKeys(moduleAccessByKey(modules))

/** Whether the member may open each module listed, by key; a module listed with no key is left out. */
fun moduleAccessByKey(modules: List<ListModules200ResponseModulesInner>): Map<String, ModuleAccess> =
    modules
        .mapNotNull { module ->
            val key = module.key ?: return@mapNotNull null
            key to
                when {
                    module.permission == Permission.none -> ModuleAccess.NotAvailable
                    !module.on -> ModuleAccess.SwitchedOff
                    module.permission == Permission.edit -> ModuleAccess.Open(ModulePermission.Edit)
                    else -> ModuleAccess.Open(ModulePermission.View)
                }
        }.toMap()

private fun openKeys(modules: Map<String, ModuleAccess>): Set<String> = modules.filterValues { it is ModuleAccess.Open }.keys
