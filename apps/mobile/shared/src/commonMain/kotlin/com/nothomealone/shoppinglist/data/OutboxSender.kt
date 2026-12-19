package com.nothomealone.shoppinglist.data

import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.NotSignedInException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.live.ReconnectBackoff
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.platform.isOnline
import com.nothomealone.shoppinglist.offline.DroppedChangeEntity
import com.nothomealone.shoppinglist.offline.OutboxDao
import com.nothomealone.shoppinglist.offline.OutboxEntity
import io.ktor.client.HttpClient
import io.ktor.client.request.header
import io.ktor.client.request.patch
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.jsonObject
import kotlin.time.Clock
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.seconds

/**
 * How a pass over the outbox ended: [Sent], every entry applied or dropped; [Unreachable], no answer or a
 * failing server, the rest waiting for a retry; [Held], the member's session can't send now (it ended, or
 * must change first), the rest kept until the next pass.
 */
enum class SendOutcome { Sent, Unreachable, Held }

/** An online-only action asked for while the server can't be reached: it needs a connection (design 6.7). */
class NeedsConnectionException : IllegalStateException("The shopping list needs a connection for this")

/**
 * Sends the member's outbox in order through the items' routes (live-updates 0007), as the web's sender
 * does: now, whenever a change is put in, when the network comes back, and after a failed pass with a
 * backoff. A change the server can never take is dropped and named in the notice, and once an add is
 * dropped every later change to its item goes too. Once a pass has sent anything the shopping list's
 * queries load again, so the screens show what the server made of it; the sent changes keep showing until
 * then ([Outbox.forgetSent]).
 *
 * The app's root starts it once with [run] (App.kt), beside the live-updates socket.
 */
class OutboxSender(
    private val outbox: Outbox,
    private val outboxDao: OutboxDao,
    private val signedInApi: SignedInApi,
    private val httpClient: HttpClient,
    private val session: StateFlow<SessionState>,
    private val networkMonitor: NetworkMonitor,
    private val queryCache: QueryCache,
    private val clock: Clock = Clock.System,
) {
    private val backoff = ReconnectBackoff(firstStep = 1.seconds)
    private val passLock = Mutex()
    private val wakes = Channel<Unit>(Channel.CONFLATED)
    private val sendingState = MutableStateFlow<OutboxSending>(OutboxSending.Idle)
    private val sentFlow = MutableSharedFlow<Int>(extraBufferCapacity = 1)

    /**
     * Whether changes may have waited for a connection, so the next pass that sends them says so (design
     * 6.8): after a pass that found the phone offline, the server unreachable or the session held, and at
     * start, for what waited from before. A change made online goes at once, unannounced. Read under [passLock].
     */
    private var catchingUp = true

    /** Whether changes that waited are going out now, and how many: "Sending {{count}} changes…". */
    val sending: StateFlow<OutboxSending> = sendingState.asStateFlow()

    /** How many changes that waited a pass just applied, once it applied any: "Back online. {{count}} changes sent.". */
    val sent: SharedFlow<Int> = sentFlow.asSharedFlow()

    /** Sends whenever there is reason to, until cancelled. */
    suspend fun run() {
        coroutineScope {
            launch { outbox.enqueued.collect { wakes.trySend(Unit) } }
            launch { onReconnect() }
            launch { session.map { (it as? SessionState.SignedIn)?.member?.id }.distinctUntilChanged().collect { wakes.trySend(Unit) } }
            while (true) {
                val outcome = pass()
                if (outcome == SendOutcome.Unreachable && networkMonitor.isOnline) {
                    withTimeoutOrNull(backoff.next()) { wakes.receive() }
                } else {
                    if (outcome == SendOutcome.Sent) backoff.reset()
                    wakes.receive()
                }
            }
        }
    }

    /**
     * Runs an action that needs a connection (any change to a list itself, deleting an item, clearing the
     * bought ones, the favourites, the history and the category order) only once the outbox is sent, so it
     * never overtakes the changes made before it. Offline, or with the server unreachable, it fails with
     * [NeedsConnectionException] rather than wait; held, the action answers why itself.
     */
    suspend fun <T> whenOutboxEmpty(action: suspend () -> T): T {
        if (!networkMonitor.isOnline || pass() == SendOutcome.Unreachable) throw NeedsConnectionException()
        return action()
    }

    /** Sends what waits now; answers how it ended, after any pass already running. */
    suspend fun pass(): SendOutcome =
        passLock.withLock {
            val outcome =
                if (!networkMonitor.isOnline) {
                    SendOutcome.Unreachable
                } else {
                    try {
                        sendAll(announced = catchingUp)
                    } finally {
                        sendingState.value = OutboxSending.Idle
                    }
                }
            catchingUp = outcome != SendOutcome.Sent
            if (outcome != SendOutcome.Sent) outbox.stopSavingAll()
            outcome
        }

    /** Back online, the module's queries load again from the server, after what waited was sent. */
    private suspend fun onReconnect() {
        networkMonitor.network
            .map { it != null }
            .distinctUntilChanged()
            .drop(1)
            .filter { it }
            .collect {
                pass()
                queryCache.invalidate(ShoppingQueries.ROOT)
            }
    }

    /** Sends every entry, reading the outbox again until it is empty; [announced], it shows as sending and sent. */
    private suspend fun sendAll(announced: Boolean): SendOutcome {
        val droppedAdds = mutableSetOf<String>()
        var applied = 0
        var handledAny = false
        var outcome = SendOutcome.Sent
        while (outcome == SendOutcome.Sent) {
            val entries = outbox.entries()
            if (entries.isEmpty()) break
            handledAny = true
            if (announced) sendingState.value = OutboxSending.Sending(entries.size)
            for (entry in entries) {
                val result = sendEntry(entry, droppedAdds)
                if (result == EntryResult.Applied) applied++
                outcome = result.outcome
                if (outcome != SendOutcome.Sent) break
            }
        }
        // The lists load again once they hold what was sent; items dropped show as they are too.
        if (outcome == SendOutcome.Sent && handledAny) reloadWithSent()
        if (announced && applied > 0) sentFlow.tryEmit(applied)
        return outcome
    }

    /**
     * Has the shopping list's queries load again, and once the lists the sent changes are on have, takes those
     * changes off them, so their items never show as before meanwhile. It waits only for the lists shown now,
     * and not for long, as a screen may stop showing one meanwhile.
     */
    private suspend fun reloadWithSent() {
        queryCache.invalidate(ShoppingQueries.ROOT)
        withTimeoutOrNull(RELOAD_WAIT) {
            coroutineScope {
                outbox.sentListIds().forEach { listId -> launch { queryCache.refresh(ShoppingQueries.list(listId)) } }
            }
        }
        outbox.forgetSent()
    }

    /** Sends, or drops, one entry; a dropped one never holds up the next. */
    private suspend fun sendEntry(
        entry: OutboxEntity,
        droppedAdds: MutableSet<String>,
    ): EntryResult {
        if (entry.itemId in droppedAdds || isTooOld(entry)) {
            drop(entry, problemType = null, droppedAdds)
            return EntryResult.Dropped
        }
        return try {
            send(entry)
            // Shown as sent before it leaves the outbox, so its item never shows as before meanwhile.
            outbox.markSent(entry)
            outboxDao.remove(entry.sequence)
            EntryResult.Applied
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            when (verdictOn(failure)) {
                Verdict.Hold -> {
                    EntryResult.Held
                }

                Verdict.Retry -> {
                    EntryResult.Unreachable
                }

                Verdict.Drop -> {
                    drop(entry, (failure as ApiProblemException).problem.type, droppedAdds)
                    EntryResult.Dropped
                }
            }
        }
    }

    private suspend fun drop(
        entry: OutboxEntity,
        problemType: String?,
        droppedAdds: MutableSet<String>,
    ) {
        val dropped =
            DroppedChangeEntity(
                changeId = entry.changeId,
                itemName = entry.itemName,
                problemType = problemType,
                droppedAt = clock.now().toEpochMilliseconds(),
            )
        outboxDao.drop(entry, dropped)
        outbox.stopSaving(entry.changeId)
        if (entry.outboxKind == OutboxKind.Add) droppedAdds += entry.itemId
    }

    /** Older than the server remembers applied changes: a repeat could apply twice, so never sent. */
    private fun isTooOld(entry: OutboxEntity): Boolean =
        clock.now().toEpochMilliseconds() - entry.createdAt > APPLIED_CHANGE_RETENTION.inWholeMilliseconds

    /** Sends one entry through the item's own route: an add with its id in the body, the others with an Idempotency-Key. */
    private suspend fun send(entry: OutboxEntity) {
        val api = signedInApi.api()
        when (entry.outboxKind) {
            OutboxKind.Add -> api.addShoppingItem(entry.listId, entry.newItem().toRequest(entry.itemId))
            OutboxKind.Tick -> api.tickShoppingItem(entry.itemId, idempotencyKey = entry.changeId)
            OutboxKind.Untick -> api.untickShoppingItem(entry.itemId, idempotencyKey = entry.changeId)
            OutboxKind.Edit -> sendEdit(entry)
        }
    }

    // By hand, not the generated request: it leaves nulls out, and null is how a unit or a note is cleared.
    private suspend fun sendEdit(entry: OutboxEntity) {
        val origin = (session.value as? SessionState.SignedIn ?: throw NotSignedInException()).server.origin
        httpClient.patch("$origin$ITEMS_PATH/${entry.itemId}") {
            contentType(ContentType.Application.Json)
            header(IDEMPOTENCY_KEY, entry.changeId)
            setBody(OfflineJson.parseToJsonElement(checkNotNull(entry.payload)).jsonObject)
        }
    }

    private enum class EntryResult(
        val outcome: SendOutcome,
    ) {
        Applied(SendOutcome.Sent),
        Dropped(SendOutcome.Sent),
        Unreachable(SendOutcome.Unreachable),
        Held(SendOutcome.Held),
    }

    private companion object {
        const val ITEMS_PATH = "/api/v1/shopping-list/items"
        const val IDEMPOTENCY_KEY = "idempotency-key"

        /** How long the server remembers an applied change's key (shopping-list routes' APPLIED_CHANGE_RETENTION_DAYS). */
        val APPLIED_CHANGE_RETENTION = 30.days

        /** How long a pass waits for the lists shown to load again with what it sent. */
        val RELOAD_WAIT = 10.seconds
    }
}

/** What to do with an entry the server didn't apply. */
internal enum class Verdict { Drop, Hold, Retry }

/**
 * A change that no longer applies (its item gone, its list archived or another's, or a request the server
 * can never take) is dropped; one refused for the member's session or the module waits, kept, as does one
 * with no answer or a failing server.
 */
internal fun verdictOn(failure: Exception): Verdict {
    if (failure !is ApiProblemException) return Verdict.Retry
    val status = failure.problem.status
    return when {
        status == UNAUTHORIZED || failure.problem.type in HOLDING_PROBLEMS -> Verdict.Hold
        status >= SERVER_ERROR || status in RETRY_STATUSES -> Verdict.Retry
        else -> Verdict.Drop
    }
}

private const val UNAUTHORIZED = 401
private const val SERVER_ERROR = 500

/** Statuses that say "later", not "never": request timeout and too many requests. */
private val RETRY_STATUSES = setOf(408, 429)

/** Problems about the member's session or the module rather than the change: sent once that is put right. */
private val HOLDING_PROBLEMS =
    setOf(
        "/problems/sign-in-required",
        "/problems/password-change-required",
        "/problems/recent-sign-in-required",
        "/problems/second-factor-enrolment-required",
        "/problems/module-switched-off",
    )
