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

    /** The enabled modules with the member's permission on each, as loaded, or why they couldn't be. */
    private val permissions: Flow<LoadState<Map<String, ModulePermission>>> =
        queryCache.observe(ModuleQueries.ENABLED) { enabledModulePermissions(fetchModules()) }

    /** The keys of the enabled modules as loaded, or why they couldn't be. */
    val keys: Flow<LoadState<Set<String>>> =
        permissions.map { state ->
            when (state) {
                is LoadState.Content -> LoadState.Content(state.data.keys, state.loadedAt, state.staleError)
                is LoadState.Error -> state
                LoadState.Loading -> LoadState.Loading
            }
        }

    /**
     * The member's permission on the module of [key], null until loaded or while it is off; the last loaded
     * one while a reload fails. A module's screens hide what changes anything without [ModulePermission.Edit].
     */
    fun permissionOf(key: String): Flow<ModulePermission?> =
        permissions
            .map { state -> (state as? LoadState.Content)?.data?.get(key) }
            .distinctUntilChanged()

    /**
     * The enabled modules' entries, in registration order; none until the modules have loaded once, and
     * the last loaded ones while a reload fails.
     */
    val entries: Flow<List<ModuleEntry>> =
        keys
            .map { state -> (state as? LoadState.Content)?.data.orEmpty() }
            .distinctUntilChanged()
            .map { enabled -> this.registered.filter { it.key in enabled } }
}

/** What the member may do in an enabled module: see it, or change it too. */
enum class ModulePermission { View, Edit }

/** The keys of the modules that are on with a permission other than none. */
fun enabledModuleKeys(modules: List<ListModules200ResponseModulesInner>): Set<String> = enabledModulePermissions(modules).keys

/** The modules that are on with a permission other than none, with that permission. */
fun enabledModulePermissions(modules: List<ListModules200ResponseModulesInner>): Map<String, ModulePermission> =
    modules
        .filter { it.on }
        .mapNotNull { module ->
            val key = module.key ?: return@mapNotNull null
            when (module.permission) {
                Permission.edit -> key to ModulePermission.Edit
                Permission.view -> key to ModulePermission.View
                Permission.none -> null
            }
        }.toMap()
