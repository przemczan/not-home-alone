package com.nothomealone.settings.updates

import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.api.models.GetUpdateSettings200Response
import com.nothomealone.api.models.InstallUpdateRequest
import com.nothomealone.api.models.SwitchUpdateBranchRequest
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.ProblemTypes
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.settings.SettingsQueries
import com.nothomealone.shell.confirm.ConfirmedAct
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
import io.ktor.client.call.body
import io.ktor.http.HttpHeaders
import io.ktor.http.fromHttpToGmtDate
import io.ktor.util.reflect.typeInfo
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/**
 * Settings › Updates' data: the release running and the latest, Check now, Install update and the run
 * it starts, which [UpdateRunFollower] follows through [run]. Admins only.
 */
interface UpdatesRepository {
    val overview: Flow<LoadState<UpdatesOverview>>

    /** Whether beta versions count as releases. */
    val includeBetas: Flow<LoadState<Boolean>>

    /** Saves whether betas count. The server then checks again when it may, so the overview loads again too. */
    suspend fun setIncludeBetas(include: Boolean)

    /** Pull to refresh, "Try again", coming back to the screen, and a followed run once it ended. */
    suspend fun refresh()

    /**
     * Asks GitHub for the latest release now and answers the new overview, which the screen then shows; a failed
     * check still answers one, with its [ReleaseCheck.failure]. Fails with an [ApiProblemException] of
     * [UpdateProblems.RATE_LIMITED], whose [retryAt] says when to try again, or [UpdateProblems.RELEASE_CHECK_OFF].
     */
    suspend fun checkNow(): UpdatesOverview

    /**
     * Starts installing [version], the latest release (in git mode, the version of the branch's latest commit), through Confirm it's you, and answers the new run once it
     * started (null only if the server answers none); [UpdateRunFollower] follows it from there. Fails with an
     * [ApiProblemException] of [UpdateProblems.UPDATE_IN_PROGRESS], [UpdateProblems.UPDATE_NOT_NEWER],
     * [UpdateProblems.UPDATE_NOT_LATEST], [UpdateProblems.UPDATE_SAME_COMMIT] or [UpdateProblems.UPDATES_UNAVAILABLE], after which the overview loads
     * again to show what the server has.
     */
    suspend fun install(version: String): RecentSignInResult<UpdateRun?>

    /**
     * In git mode, switches the branch updates build to [branch] through Confirm it's you, and answers the new
     * overview, which the screen then shows; nothing installs. Fails with an [ApiProblemException] of
     * [UpdateProblems.BRANCH_MIGRATIONS_MISSING], [UpdateProblems.BRANCH_SWITCH_FAILED],
     * [UpdateProblems.UPDATE_IN_PROGRESS] or [UpdateProblems.UPDATES_UNAVAILABLE], after which the overview loads again.
     */
    suspend fun switchBranch(branch: String): RecentSignInResult<UpdatesOverview>

    /** The last run as it stands now; null before the first. What [UpdateRunFollower] polls. */
    suspend fun run(): UpdateRun?
}

/** The problems Check now, Install update and switching the branch answer (packages/contracts/src/problem.ts). */
object UpdateProblems {
    /** Check now asked too often: [retryAt] reads when it may ask again. */
    const val RATE_LIMITED = "/problems/rate-limited"

    /** `UPDATE_CHECK=false`: the server never asks GitHub. */
    const val RELEASE_CHECK_OFF = "/problems/release-check-off"

    /** A run is already going. */
    const val UPDATE_IN_PROGRESS = "/problems/update-in-progress"

    /** The release isn't newer than the one running. */
    const val UPDATE_NOT_NEWER = "/problems/update-not-newer"

    /** The release isn't the latest the check found; the check has passed it since. In git mode, the commit isn't. */
    const val UPDATE_NOT_LATEST = "/problems/update-not-latest"

    /** In git mode: the branch's latest commit is the one running. */
    const val UPDATE_SAME_COMMIT = "/problems/update-same-commit"

    /** Updates from Settings are switched off or unsupported on this install; or, switching the branch, it isn't in git mode. */
    const val UPDATES_UNAVAILABLE = "/problems/updates-unavailable"

    /** The branch to switch to lacks a migration the database ran, so its build couldn't open the database. */
    const val BRANCH_MIGRATIONS_MISSING = "/problems/branch-migrations-missing"

    /** The branch couldn't be fetched or isn't allowed; the problem's detail says why. */
    const val BRANCH_SWITCH_FAILED = "/problems/branch-switch-failed"
}

/**
 * When a [UpdateProblems.RATE_LIMITED] Check now may be asked again, by its `Retry-After` header (seconds, or an
 * HTTP date), rounded up to the minute as the web shows it; null without a header that reads, when the screen says
 * "in a moment" instead.
 */
fun retryAt(
    problem: ApiProblemException,
    now: Instant = Clock.System.now(),
): Instant? {
    val value = problem.headers[HttpHeaders.RetryAfter]?.trim()
    if (value.isNullOrEmpty()) return null
    val at =
        if (value.all { it.isDigit() }) {
            value.toLongOrNull()?.let { now + it.seconds } ?: return null
        } else {
            runCatching { Instant.fromEpochMilliseconds(value.fromHttpToGmtDate().timestamp) }.getOrNull() ?: return null
        }
    val minute = 1.minutes.inWholeMilliseconds
    val millis = at.toEpochMilliseconds()
    return Instant.fromEpochMilliseconds((millis + minute - 1).floorDiv(minute) * minute)
}

/** [UpdatesRepository] on the server's API, through the QueryCache under [SettingsQueries.UPDATES]. */
class ApiUpdatesRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    private val recentSignIn: RecentSignInRunner,
) : UpdatesRepository {
    // Made once, so a screen collecting it again on recomposition doesn't load again after an error.
    override val overview: Flow<LoadState<UpdatesOverview>> =
        queryCache.observe(SettingsQueries.UPDATES) {
            signedInApi
                .api()
                .getUpdates()
                .typedBody<UpdatesOverviewBody>(typeInfo<UpdatesOverviewBody>())
                .toOverview()
        }

    override val includeBetas: Flow<LoadState<Boolean>> =
        queryCache.observe(SettingsQueries.INCLUDE_BETAS) {
            signedInApi
                .api()
                .getUpdateSettings()
                .body()
                .includeBetas
        }

    override suspend fun setIncludeBetas(include: Boolean) {
        val saved = signedInApi.api().changeUpdateSettings(GetUpdateSettings200Response(include)).body()
        queryCache.put(SettingsQueries.INCLUDE_BETAS, saved.includeBetas)
        queryCache.refresh(SettingsQueries.UPDATES)
    }

    override suspend fun refresh() =
        coroutineScope {
            launch { queryCache.refresh(SettingsQueries.INCLUDE_BETAS) }
            queryCache.refresh(SettingsQueries.UPDATES)
        }

    override suspend fun checkNow(): UpdatesOverview {
        val overview =
            signedInApi
                .api()
                .checkForUpdates()
                .typedBody<UpdatesOverviewBody>(typeInfo<UpdatesOverviewBody>())
                .toOverview()
        queryCache.put(SettingsQueries.UPDATES, overview)
        return overview
    }

    override suspend fun install(version: String): RecentSignInResult<UpdateRun?> =
        recentSignIn.run(AdminWebPaths.UPDATES, ConfirmedAct.UpdatingServer) {
            try {
                signedInApi
                    .api()
                    .installUpdate(InstallUpdateRequest(version))
                    .typedBody<UpdatesBody>(typeInfo<UpdatesBody>())
                    .run
                    ?.toRun()
            } catch (problem: ApiProblemException) {
                // A run already going, or a release the check has since passed: show what the server has.
                if (problem.problem.type != ProblemTypes.RECENT_SIGN_IN_REQUIRED) queryCache.invalidate(SettingsQueries.UPDATES)
                throw problem
            }
        }

    override suspend fun switchBranch(branch: String): RecentSignInResult<UpdatesOverview> =
        recentSignIn.run(AdminWebPaths.UPDATES, ConfirmedAct.ChangingUpdateBranch) {
            try {
                val overview =
                    signedInApi
                        .api()
                        .switchUpdateBranch(SwitchUpdateBranchRequest(branch))
                        .typedBody<UpdatesOverviewBody>(typeInfo<UpdatesOverviewBody>())
                        .toOverview()
                queryCache.put(SettingsQueries.UPDATES, overview)
                overview
            } catch (problem: ApiProblemException) {
                // A run going, or a branch gone since the last check: show what the server has.
                if (problem.problem.type != ProblemTypes.RECENT_SIGN_IN_REQUIRED) queryCache.invalidate(SettingsQueries.UPDATES)
                throw problem
            }
        }

    override suspend fun run(): UpdateRun? =
        signedInApi
            .api()
            .getUpdateRun()
            .typedBody<UpdatesBody>(typeInfo<UpdatesBody>())
            .run
            ?.toRun()
}
