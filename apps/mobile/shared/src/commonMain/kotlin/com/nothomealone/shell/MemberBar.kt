package com.nothomealone.shell

import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.ProblemTypes
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleQueries
import com.nothomealone.platform.DeviceSettings
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * What [shellTabs] lays the bar out from: the keys of the modules [open] to the member, and those they [picked], or
 * null for a member who never chose.
 */
@Serializable
data class BarModules(
    val open: Set<String>,
    val picked: List<String>?,
)

/**
 * The signed-in member's bar as last known, on the phone too, so the app opens with it and keeps it offline
 * (docs/mobile-app/decisions/0042). The picks load through the QueryCache under [ModuleQueries.BAR], so a `bar-changed`
 * event loads them again.
 */
class MemberBar(
    private val queryCache: QueryCache,
    private val enabledModules: EnabledModules,
    private val deviceSettings: DeviceSettings,
    private val session: StateFlow<SessionState>,
    /** The keys the member picked, as `GET /api/v1/account/bar` says. */
    private val fetchPicked: suspend () -> List<String>?,
    /** Saves the picks, or null to clear them, and answers what the server keeps, as `PUT /api/v1/account/bar` does. */
    private val savePicked: suspend (List<String>?) -> List<String>?,
) : SignOutCleaner {
    /** With whose it is: what a screen under way writes as the member signs out must not be the next member's bar. */
    private val lastKnown = MutableStateFlow<KnownBar?>(null)

    private val picked: Flow<LoadState<List<String>?>> = queryCache.observe(ModuleQueries.BAR, ::fetchPickedOrDefault)

    /**
     * The bar now: the last known one until both the modules and the picks load, and null while there is none, so the
     * default never shows before the member's own.
     */
    val modules: Flow<BarModules?> =
        flow {
            val memberId = signedInMemberId() ?: return@flow emit(null)
            val known = lastKnownOf(memberId) ?: savedOf(memberId)?.also { lastKnown.value = KnownBar(memberId, it) }
            emit(known)
            emitAll(
                combine(enabledModules.keys, picked, ::Pair).map { (open, picked) ->
                    barOf(open, picked, lastKnownOf(memberId))?.also { bar ->
                        keep(KnownBar(memberId, bar), onPhone = open is LoadState.Content && picked is LoadState.Content)
                    }
                },
            )
        }.distinctUntilChanged()

    /** What [modules] says now, for the shell's first frame. */
    val current: BarModules? get() = signedInMemberId()?.let(::lastKnownOf)

    /** Saves the member's [picks], or null for the default bar, and has [modules] follow; throws when it couldn't. */
    suspend fun save(picks: List<String>?) = queryCache.put(ModuleQueries.BAR, savePicked(picks))

    override suspend fun clear() {
        lastKnown.value = null
        deviceSettings.setMemberBar(null)
    }

    /**
     * A server too old to keep bars has no such route; its members have the default bar. Only the server's own answer
     * says so: a proxy's 404 while the server is away must not take the member's bar.
     */
    private suspend fun fetchPickedOrDefault(): List<String>? =
        try {
            fetchPicked()
        } catch (failure: ApiProblemException) {
            if (failure.problem.type == ProblemTypes.NOT_FOUND) null else throw failure
        }

    private fun signedInMemberId(): String? = (session.value as? SessionState.SignedIn)?.member?.id

    private fun lastKnownOf(memberId: String): BarModules? = lastKnown.value?.takeIf { it.memberId == memberId }?.bar

    private suspend fun savedOf(memberId: String): BarModules? =
        deviceSettings
            .memberBar()
            ?.let(::decodeKnownBar)
            ?.takeIf { it.memberId == memberId }
            ?.bar

    private suspend fun keep(
        known: KnownBar,
        onPhone: Boolean,
    ) {
        lastKnown.value = known
        if (onPhone) deviceSettings.setMemberBar(json.encodeToString(KnownBar.serializer(), known))
    }

    private fun decodeKnownBar(text: String): KnownBar? =
        try {
            json.decodeFromString(KnownBar.serializer(), text)
        } catch (_: IllegalArgumentException) {
            null
        }

    @Serializable
    private data class KnownBar(
        val memberId: String,
        val bar: BarModules,
    )

    private companion object {
        val json = Json { ignoreUnknownKeys = true }
    }
}

/** What loaded, and [last] for what didn't; null until both the open modules and the picks are known. */
private fun barOf(
    open: LoadState<Set<String>>,
    picked: LoadState<List<String>?>,
    last: BarModules?,
): BarModules? {
    val openKeys = (open as? LoadState.Content)?.data ?: last?.open ?: return null
    return when {
        picked is LoadState.Content -> BarModules(openKeys, picked.data)

        last != null -> BarModules(openKeys, last.picked)

        // The picks can't be had: the default bar is better than none.
        picked is LoadState.Error -> BarModules(openKeys, picked = null)

        else -> null
    }
}
