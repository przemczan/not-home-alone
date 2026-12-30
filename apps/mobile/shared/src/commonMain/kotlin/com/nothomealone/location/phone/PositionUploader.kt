package com.nothomealone.location.phone

import com.nothomealone.api.models.UploadLocationPositions200Response
import com.nothomealone.api.models.UploadLocationPositionsRequest
import com.nothomealone.api.models.UploadLocationPositionsRequestPositionsInner
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.NotSignedInException
import kotlinx.coroutines.CancellationException
import kotlin.time.Instant

/** Whether the member shares now, as an upload's answer says. */
enum class OwnSharing { On, Paused, Off }

/** What an upload's answer means for the queue (docs/location/decisions/0004-sending-and-offline-queue.md). */
sealed interface UploadAnswer {
    /** Stored, but for the positions [refused] names with their reasons by id; the batch leaves the queue. */
    data class Stored(
        val refused: Map<String, String>,
        val watched: Boolean,
        val sharing: OwnSharing,
        /** What the phone goes on for beside sharing, whatever [sharing] says. */
        val sendFor: Set<PrivatePurpose> = emptySet(),
        /** Whether the server has the one switch over every use of the location. */
        val oneSwitch: Boolean = false,
    ) : UploadAnswer

    /** 422: the request as a whole can't be taken, so the batch is dropped and can't block the queue. */
    data object Malformed : UploadAnswer

    /** 401, or no session: sending stops until the member signs in again. */
    data object SignedOut : UploadAnswer

    /** 403: the member may no longer share; the queue is cleared and the service stops. */
    data object NoEdit : UploadAnswer

    /** 404 `module-switched-off`: the queue is cleared and the service stops. */
    data object ModuleSwitchedOff : UploadAnswer

    /** No answer, or one that says "later": a network error, a timeout, 5xx, 408, 429 or anything unforeseen. */
    data object Retry : UploadAnswer
}

/**
 * Sends one batch of the queue through `POST /api/v1/location/positions` and says what its answer means. A server
 * refuses a batch with 422 for a field added after it, so that batch goes again without the fields added since,
 * the newest first (docs/location/decisions/0010-who-is-moving.md).
 */
class PositionUploader(
    private val api: LocationPhoneApi,
) {
    suspend fun upload(batch: List<QueuedPositionEntity>): UploadAnswer {
        var sent = batch
        var answer = send(sent)
        for (without in fieldsAddedLater) {
            if (answer != UploadAnswer.Malformed) break
            val simpler = sent.map(without)
            if (simpler == sent) continue
            sent = simpler
            answer = send(sent)
        }
        return answer
    }

    private suspend fun send(batch: List<QueuedPositionEntity>): UploadAnswer =
        try {
            val answer = api.uploadPositions(UploadLocationPositionsRequest(batch.map { it.toRequest() }))
            UploadAnswer.Stored(
                refused = answer.refused.associate { it.id to it.reason.value },
                watched = answer.watched,
                sharing =
                    when (answer.sharing) {
                        UploadLocationPositions200Response.Sharing.on -> OwnSharing.On
                        UploadLocationPositions200Response.Sharing.paused -> OwnSharing.Paused
                        UploadLocationPositions200Response.Sharing.off -> OwnSharing.Off
                    },
                sendFor = answer.privatePurposes(),
                oneSwitch = answer.location != null,
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: NotSignedInException) {
            UploadAnswer.SignedOut
        } catch (problem: ApiProblemException) {
            answerTo(problem.problem.status, problem.problem.type)
        } catch (_: Exception) {
            UploadAnswer.Retry
        }
}

/** A server older than places for connections says only whether own reminders need the phone, or nothing at all. */
private fun UploadLocationPositions200Response.privatePurposes(): Set<PrivatePurpose> =
    sendFor?.let(PrivatePurpose::of)
        ?: if (sendForOwnReminders == true) setOf(PrivatePurpose.OwnReminders) else emptySet()

internal fun answerTo(
    status: Int,
    type: String,
): UploadAnswer =
    when {
        status == UNPROCESSABLE -> UploadAnswer.Malformed
        status == UNAUTHORIZED -> UploadAnswer.SignedOut
        status == FORBIDDEN -> UploadAnswer.NoEdit
        status == NOT_FOUND && type == MODULE_SWITCHED_OFF -> UploadAnswer.ModuleSwitchedOff
        else -> UploadAnswer.Retry
    }

private fun QueuedPositionEntity.toRequest() =
    UploadLocationPositionsRequestPositionsInner(
        id = id,
        recordedAt = Instant.fromEpochMilliseconds(recordedAt),
        latitude = latitude,
        longitude = longitude,
        accuracyM = accuracyM,
        mode = UploadLocationPositionsRequestPositionsInner.Mode.entries.first { it.value == mode },
        moving = moving,
        batteryPercent = batteryPercent,
        silentAtRest = silentAtRest,
    )

/** Leaves out each field an older server doesn't know, the newest first. */
private val fieldsAddedLater: List<(QueuedPositionEntity) -> QueuedPositionEntity> =
    listOf(
        { it.copy(silentAtRest = null) },
        { it.copy(moving = null) },
    )

private const val UNAUTHORIZED = 401
private const val FORBIDDEN = 403
private const val NOT_FOUND = 404
private const val UNPROCESSABLE = 422
private const val MODULE_SWITCHED_OFF = "/problems/module-switched-off"
