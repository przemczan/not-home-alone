package com.nothomealone.version

import com.nothomealone.auth.ApiMeta
import com.nothomealone.auth.MetaCheck
import com.nothomealone.auth.MetaVerdict
import com.nothomealone.auth.ServerAddress
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ProblemTypes
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlin.time.TimeMark
import kotlin.time.TimeSource

/** The full screen that stops the app when it and the server share no API version. */
sealed interface VersionPrompt {
    val server: ServerAddress

    /** The server's `/api/meta`, null when a `410` came before any check answered. */
    val serverMeta: ApiMeta?

    data class UpdateApp(
        override val server: ServerAddress,
        override val serverMeta: ApiMeta?,
    ) : VersionPrompt

    data class UpdateServer(
        override val server: ServerAddress,
        override val serverMeta: ApiMeta,
    ) : VersionPrompt
}

/**
 * Checks `/api/meta` at start and when the app returns to the foreground an hour or more after the last
 * check, and turns a missing common version or a `410 api-version-retired` into a [VersionPrompt]
 * (docs/mobile-app/decisions/0018, architecture 0014).
 */
class VersionGate(
    private val metaCheck: MetaCheck,
    private val timeSource: TimeSource = TimeSource.Monotonic,
    private val recheckAfter: Duration = 1.hours,
) {
    private val currentPrompt = MutableStateFlow<VersionPrompt?>(null)
    val prompt: StateFlow<VersionPrompt?> = currentPrompt.asStateFlow()

    private val lastMeta = MutableStateFlow<ApiMeta?>(null)

    /** The last `/api/meta` a server answered, for its release on the sign-in screen. */
    val meta: StateFlow<ApiMeta?> = lastMeta.asStateFlow()

    private var lastServer: ServerAddress? = null
    private var lastCheck: TimeMark? = null

    /** How often [forget] was called, so a check under way then knows its answer no longer applies. */
    private var timesForgotten = 0

    /**
     * Checks [server] now; a version mismatch opens the prompt, anything else closes it. An answer that comes after
     * [forget] is returned but not kept, as the member is choosing another server by then.
     */
    suspend fun check(server: ServerAddress): MetaVerdict {
        val forgottenBefore = timesForgotten
        val verdict = metaCheck.check(server)
        if (timesForgotten != forgottenBefore) return verdict
        lastServer = server
        lastCheck = timeSource.markNow()
        when (verdict) {
            is MetaVerdict.Ok -> {
                lastMeta.value = verdict.meta
                currentPrompt.value = null
            }

            is MetaVerdict.AppTooOld -> {
                lastMeta.value = verdict.meta
                currentPrompt.value = VersionPrompt.UpdateApp(server, verdict.meta)
            }

            is MetaVerdict.ServerTooOld -> {
                lastMeta.value = verdict.meta
                currentPrompt.value = VersionPrompt.UpdateServer(server, verdict.meta)
            }

            // Offline or a passing failure doesn't stop an app that worked: the next check decides.
            else -> {
                Unit
            }
        }
        return verdict
    }

    /** Back in the foreground: checks [server] again once [recheckAfter] has passed since the last check. */
    suspend fun onForeground(server: ServerAddress) {
        val since = lastCheck
        if (since == null || lastServer != server || since.elapsedNow() >= recheckAfter) check(server)
    }

    /** Every API answer passes here first: a retired version means this app must be updated. */
    fun onProblem(problem: ApiProblem) {
        if (problem.status != RETIRED_STATUS || problem.type != ProblemTypes.API_VERSION_RETIRED) return
        val server = lastServer ?: return
        currentPrompt.value = VersionPrompt.UpdateApp(server, lastMeta.value)
    }

    /** Another server is being chosen: what was known of this one no longer applies. */
    fun forget() {
        timesForgotten++
        currentPrompt.value = null
        lastMeta.value = null
        lastServer = null
        lastCheck = null
    }

    private companion object {
        const val RETIRED_STATUS = 410
    }
}
