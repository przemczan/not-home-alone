package com.nothomealone.files.upload

import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.data.upload.TusClient
import com.nothomealone.data.upload.TusException
import com.nothomealone.data.upload.TusOffsetMismatchException
import com.nothomealone.data.upload.uploadExpiresMillis
import com.nothomealone.live.ReconnectBackoff
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.platform.isOnline
import io.ktor.util.network.UnresolvedAddressException
import io.ktor.utils.io.ByteReadChannel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.job
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.io.IOException
import kotlin.time.Clock
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant
import kotlin.uuid.Uuid

/**
 * The [UploadQueue] on tus (docs/mobile-app/decisions/0005). Uploads run in [scope], the
 * app's, so they go on when the member leaves the screen: two at a time, the others waiting in the
 * order they were picked, across every tray. Each one's row in Room ([UploadResumeDao]) keeps its
 * location and offset, so a resumed upload asks the server's offset first and goes on from there.
 *
 * A lost signal pauses the running uploads; they go on once [networkMonitor] is online again, or after a
 * backoff when the phone is online but the server didn't answer. A location past its `Upload-Expires`, or
 * one the server no longer knows, starts again from a new upload of the cached copy. Its tray in memory is
 * the truth the screens show; the rows follow it, so a restart shows the same tray.
 *
 * The app's root starts it once with [run] (App.kt), which picks the rows up again on each sign-in.
 */
class TusUploadQueue(
    private val tusClient: TusClient,
    private val fileStore: UploadFileStore,
    private val dao: UploadResumeDao,
    private val networkMonitor: NetworkMonitor,
    private val session: StateFlow<SessionState>,
    private val scope: CoroutineScope,
    private val clock: Clock = Clock.System,
    private val backoff: ReconnectBackoff = ReconnectBackoff(firstStep = 1.seconds),
) : UploadQueue,
    SignOutCleaner {
    /** An upload's row with where it stands now. */
    private data class Entry(
        val row: UploadResumeEntity,
        val state: UploadState,
    )

    /** Every tray's uploads, in [UploadResumeEntity.position]'s order. */
    private val entries = MutableStateFlow<List<Entry>>(emptyList())
    private val maxFileSizeState = MutableStateFlow<Long?>(null)

    /** Guards [jobs] and [retryJob], and which upload starts next. */
    private val lock = Mutex()
    private val jobs = mutableMapOf<String, Job>()
    private var retryJob: Job? = null

    override val maxFileSize: Flow<Long?> = maxFileSizeState.asStateFlow()

    override fun uploads(tray: String): Flow<List<Upload>> =
        entries
            .map { all -> all.filter { it.row.tray == tray }.map { it.toUpload() } }
            .distinctUntilChanged()

    /** Pauses and resumes the uploads with the connection, and picks the rows up on each sign-in, until cancelled. */
    suspend fun run() {
        coroutineScope {
            launch {
                networkMonitor.network.map { it != null }.distinctUntilChanged().collect { online ->
                    if (online) queuePaused() else pauseRunning()
                }
            }
            session
                .map { (it as? SessionState.SignedIn)?.member?.id }
                .distinctUntilChanged()
                .filterNotNull()
                .collect { resume() }
        }
    }

    override suspend fun add(
        tray: String,
        files: List<PickedFile>,
    ) {
        val copies = mutableListOf<CachedFile>()
        try {
            files.forEach { copies += fileStore.copyIn(it) }
        } catch (exception: Exception) {
            copies.forEach { fileStore.delete(it.path) }
            throw exception
        }
        lock.withLock {
            val last = maxOf(dao.lastPosition() ?: 0, entries.value.maxOfOrNull { it.row.position } ?: 0)
            val rows =
                copies.mapIndexed { index, copy ->
                    UploadResumeEntity(
                        id = Uuid.random().toString(),
                        tray = tray,
                        position = last + 1 + index,
                        name = copy.description.name,
                        mediaType = copy.description.mediaType,
                        size = copy.description.size,
                        cachedPath = copy.path,
                        location = null,
                        uploadOffset = 0,
                        expiresAt = null,
                        fileId = null,
                        failure = null,
                        maxSize = null,
                    )
                }
            dao.insert(rows)
            entries.update { all -> all + rows.map { Entry(it, UploadState.Waiting) } }
            startWaiting()
        }
    }

    override fun retry(uploadId: String) {
        scope.launch {
            lock.withLock {
                val failed = entries.value.find { it.row.id == uploadId }?.state as? UploadState.Failed
                if (failed?.failure?.retryable != true) return@withLock
                dao.setFailure(uploadId, failure = null, maxSize = null)
                change(uploadId) { it.copy(row = it.row.copy(failure = null, maxSize = null), state = UploadState.Waiting) }
                startWaiting()
            }
        }
    }

    override fun remove(uploadId: String) {
        scope.launch { discard(uploadId) }
    }

    private suspend fun discard(uploadId: String) {
        val job =
            lock.withLock {
                entries.update { all -> all.filterNot { it.row.id == uploadId } }
                jobs.remove(uploadId)?.also { it.cancel() }
            }
        // Once it stopped, nothing writes its row any more, and the row holds its latest location.
        job?.join()
        val row = dao.upload(uploadId) ?: return
        dao.delete(listOf(uploadId))
        fileStore.delete(row.cachedPath)
        val location = row.location
        if (location != null && row.fileId == null) bestEffort { tusClient.cancel(location) }
        lock.withLock { startWaiting() }
    }

    override suspend fun sent(
        tray: String,
        uploadIds: List<String>,
    ) {
        val ids = uploadIds.toSet()
        val stopped =
            lock.withLock {
                entries.update { all -> all.filterNot { it.row.tray == tray && it.row.id in ids } }
                ids.mapNotNull { id -> jobs.remove(id)?.also { it.cancel() } }
            }
        stopped.joinAll()
        val rows = ids.mapNotNull { dao.upload(it) }.filter { it.tray == tray }
        dao.delete(rows.map { it.id })
        rows.forEach { fileStore.delete(it.cachedPath) }
    }

    override suspend fun discardTrays(
        prefix: String,
        except: String?,
    ) = dao.all().filter { it.tray.startsWith(prefix) && it.tray != except }.forEach { discard(it.id) }

    override suspend fun resume() {
        lock.withLock {
            val now = clock.now().toEpochMilliseconds()
            val known = entries.value.mapTo(mutableSetOf()) { it.row.id }
            val (expired, kept) = dao.all().filter { it.id !in known }.partition { it.fileId == null && it.isExpiredAt(now) }
            // The server forgot them, and an upload that never finished has no file to send.
            dao.delete(expired.map { it.id })
            expired.forEach { fileStore.delete(it.cachedPath) }
            kept.firstNotNullOfOrNull { row -> row.maxSize.takeIf { row.failure == UploadFailureKinds.TOO_LARGE } }?.let {
                maxFileSizeState.value = it
            }
            entries.update { all -> (all + kept.map { Entry(it, it.restoredState()) }).sortedBy { it.row.position } }
            startWaiting()
        }
    }

    override suspend fun clear() {
        val stopped =
            lock.withLock {
                retryJob?.cancel()
                retryJob = null
                entries.value = emptyList()
                maxFileSizeState.value = null
                jobs.values.toList().also { running ->
                    jobs.clear()
                    running.forEach { it.cancel() }
                }
            }
        stopped.joinAll()
        dao.deleteAll()
        fileStore.deleteAll()
    }

    /** Starts the first waiting uploads while fewer than [MAX_RUNNING] run and the phone is online. Under [lock]. */
    private fun startWaiting() {
        if (!networkMonitor.isOnline) return
        for (entry in entries.value) {
            if (jobs.size >= MAX_RUNNING) break
            if (entry.state != UploadState.Waiting || entry.row.id in jobs) continue
            val id = entry.row.id
            change(id) { it.copy(state = UploadState.Uploading(it.row.uploadOffset)) }
            val job = scope.launch(start = CoroutineStart.LAZY) { runUpload(id) }
            jobs[id] = job
            job.start()
        }
    }

    /** Runs one upload to its end, then lets the next one start. */
    private suspend fun runUpload(id: String) {
        val job = currentCoroutineContext().job
        try {
            send(id)
        } finally {
            withContext(NonCancellable) {
                lock.withLock {
                    if (jobs[id] === job) jobs.remove(id)
                    startWaiting()
                }
            }
        }
    }

    private suspend fun send(id: String) {
        val first = entries.value.find { it.row.id == id }?.row ?: return
        var sent = first.uploadOffset
        try {
            val fileId = transfer(first) { sent = it }
            dao.setUploaded(id, fileId)
            change(id) {
                it.copy(row = it.row.copy(fileId = fileId, uploadOffset = it.row.size), state = UploadState.Uploaded(fileId))
            }
            backoff.reset()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (exception: Exception) {
            val failure = failureOf(exception)
            if (failure == null) {
                dao.setOffset(id, sent)
                change(id) { it.copy(row = it.row.copy(uploadOffset = sent), state = UploadState.Paused(sent)) }
                if (networkMonitor.isOnline) lock.withLock { retryLater() }
            } else {
                val maxSize = (failure as? UploadFailure.TooLarge)?.maxSize
                maxSize?.let { maxFileSizeState.value = it }
                dao.setFailure(id, failure.kind, maxSize)
                change(id) { it.copy(row = it.row.copy(failure = failure.kind, maxSize = maxSize), state = UploadState.Failed(failure)) }
            }
        }
    }

    /**
     * Sends [first]'s cached copy and answers the stored file's id: creates the upload when it has no live
     * location, else asks the server's offset and goes on from there. An offset the server disagrees with is
     * asked again; a location gone or expired starts over with a new upload. [onSent] gets each offset.
     */
    private suspend fun transfer(
        first: UploadResumeEntity,
        onSent: (Long) -> Unit,
    ): String {
        var row = first
        var mismatches = 0
        var restarts = 0
        while (true) {
            try {
                val location = row.location
                val source: ByteReadChannel
                if (location == null || row.isExpiredAt(clock.now().toEpochMilliseconds())) {
                    // The copy is opened first, so a copy gone creates no upload on the server.
                    source = fileStore.read(row.cachedPath, 0)
                    row =
                        try {
                            create(row)
                        } catch (exception: Exception) {
                            source.cancel(null)
                            throw exception
                        }
                } else {
                    val at = tusClient.offset(location)
                    at.fileId?.let { return it }
                    row = row.copy(uploadOffset = at.offset, expiresAt = uploadExpiresMillis(at.expires) ?: row.expiresAt)
                    dao.setOffset(row.id, row.uploadOffset)
                    keep(row)
                    source = fileStore.read(row.cachedPath, row.uploadOffset)
                }
                onSent(row.uploadOffset)
                change(row.id) { it.copy(state = UploadState.Uploading(row.uploadOffset)) }
                return try {
                    append(row, source, onSent)
                } finally {
                    source.cancel(null)
                }
            } catch (mismatch: TusOffsetMismatchException) {
                if (++mismatches > MAX_OFFSET_MISMATCHES) throw mismatch
            } catch (gone: TusException.UploadGone) {
                if (++restarts > MAX_RESTARTS) throw gone
                row = row.copy(location = null, uploadOffset = 0, expiresAt = null)
            }
        }
    }

    private suspend fun create(row: UploadResumeEntity): UploadResumeEntity {
        val created = tusClient.create(length = row.size, fileName = row.name, fileType = row.mediaType)
        val expiresAt = uploadExpiresMillis(created.expires)
        dao.setLocation(row.id, created.location, expiresAt)
        return row.copy(location = created.location, uploadOffset = 0, expiresAt = expiresAt).also(::keep)
    }

    /** Appends from [row]'s offset, keeping the offset in the row now and then, as the server's wins anyway. */
    private suspend fun append(
        row: UploadResumeEntity,
        source: ByteReadChannel,
        onSent: (Long) -> Unit,
    ): String {
        var savedAt: Instant = clock.now()
        return tusClient.append(checkNotNull(row.location), source, row.uploadOffset) { offset ->
            currentCoroutineContext().ensureActive()
            onSent(offset)
            change(row.id) { it.copy(row = it.row.copy(uploadOffset = offset), state = UploadState.Uploading(offset)) }
            val now = clock.now()
            if (now - savedAt >= OFFSET_SAVE_INTERVAL) {
                dao.setOffset(row.id, offset)
                savedAt = now
            }
        }
    }

    /** Back online: the paused uploads queue again, in their places. */
    private suspend fun queuePaused() {
        lock.withLock {
            retryJob?.cancel()
            retryJob = null
            entries.update { all -> all.map { if (it.state is UploadState.Paused) it.copy(state = UploadState.Waiting) else it } }
            startWaiting()
        }
    }

    /** Offline: the running uploads stop where the server last confirmed, as paused. */
    private suspend fun pauseRunning() {
        val stopped =
            lock.withLock {
                retryJob?.cancel()
                retryJob = null
                jobs.toMap().also { running ->
                    jobs.clear()
                    running.values.forEach { it.cancel() }
                }
            }
        stopped.values.joinAll()
        lock.withLock {
            val paused = entries.value.filter { it.row.id in stopped && it.state is UploadState.Uploading }
            paused.forEach { entry ->
                val sent = (entry.state as UploadState.Uploading).sentBytes
                dao.setOffset(entry.row.id, sent)
                change(entry.row.id) { it.copy(state = UploadState.Paused(sent)) }
            }
        }
    }

    /** The server didn't answer though the phone is online: the paused uploads try again after a backoff. Under [lock]. */
    private fun retryLater() {
        if (retryJob?.isActive == true) return
        retryJob =
            scope.launch {
                delay(backoff.next())
                queuePaused()
            }
    }

    /** Keeps [row]'s server-side fields in its entry, as its row in Room has them. */
    private fun keep(row: UploadResumeEntity) = change(row.id) { it.copy(row = row.copy(failure = it.row.failure)) }

    private fun change(
        id: String,
        transform: (Entry) -> Entry,
    ) = entries.update { all -> all.map { if (it.row.id == id) transform(it) else it } }

    private fun Entry.toUpload(): Upload =
        Upload(
            id = row.id,
            tray = row.tray,
            name = row.name,
            mediaType = row.mediaType,
            size = row.size,
            state = state,
            cachedPath = fileStore.locate(row.cachedPath),
        )

    private companion object {
        /** Uploads that run at once. */
        const val MAX_RUNNING = 2

        /** How often an upload's offset is asked again in a row before it counts as failed. */
        const val MAX_OFFSET_MISMATCHES = 3

        /** How often an upload starts over after its location was gone, in one run. */
        const val MAX_RESTARTS = 1

        val OFFSET_SAVE_INTERVAL = 2.seconds
    }
}

/** Runs a request whose failure changes nothing, such as cancelling an upload the server forgets anyway. */
private suspend fun bestEffort(block: suspend () -> Unit) {
    try {
        block()
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        // The server deletes an unfinished upload itself once it expires.
    }
}

private fun UploadResumeEntity.isExpiredAt(now: Long): Boolean = expiresAt != null && expiresAt <= now

/** Where a row picked up after a restart stands: finished and failed ones as they were, the rest waiting. */
private fun UploadResumeEntity.restoredState(): UploadState =
    when {
        fileId != null -> UploadState.Uploaded(fileId)
        failure != null -> UploadState.Failed(restoredFailure(failure, maxSize))
        else -> UploadState.Waiting
    }

private fun restoredFailure(
    kind: String,
    maxSize: Long?,
): UploadFailure =
    when (kind) {
        UploadFailureKinds.TOO_LARGE -> UploadFailure.TooLarge(maxSize)
        UploadFailureKinds.STORAGE_NEARLY_FULL -> UploadFailure.StorageNearlyFull
        else -> UploadFailure.Failed
    }

private val UploadFailure.kind: String
    get() =
        when (this) {
            is UploadFailure.TooLarge -> UploadFailureKinds.TOO_LARGE
            UploadFailure.StorageNearlyFull -> UploadFailureKinds.STORAGE_NEARLY_FULL
            UploadFailure.Failed -> UploadFailureKinds.FAILED
        }

/**
 * How [exception] ends an upload: null for a lost signal (no answer at all), which only pauses it; the
 * server's refusals and anything else fail it, 413 and 507 with their own words.
 */
internal fun failureOf(exception: Exception): UploadFailure? =
    when (exception) {
        is IOException, is UnresolvedAddressException -> null
        is TusException.UploadTooLarge -> UploadFailure.TooLarge(exception.maxSize)
        is TusException.StorageNearlyFull -> UploadFailure.StorageNearlyFull
        else -> UploadFailure.Failed
    }
