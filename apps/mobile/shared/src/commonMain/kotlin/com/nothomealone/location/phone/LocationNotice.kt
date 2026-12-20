package com.nothomealone.location.phone

import com.nothomealone.auth.MemberRole
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.mapLatest

/**
 * The one-time notice a Child without control gets when their sharing first starts (design 3.8, location
 * 0002): while the location service runs, once the server says it wasn't shown yet, it names the Parents who
 * see them. "OK" records it with [shown], so it doesn't come back on any phone.
 */
class LocationNotice(
    private val status: SharingStatus,
    service: LocationServiceControl,
) {
    private val dismissed = MutableStateFlow(false)

    /** The names of the Parents who see the Child, while the notice is due; null otherwise. */
    @OptIn(ExperimentalCoroutinesApi::class)
    val parentNames: Flow<List<String>?> =
        combine(service.running, dismissed) { running, done -> running && !done }
            .mapLatest { due -> if (due) dueNames() else null }

    /** "OK": the notice goes and the server records it was shown; if it can't now, the notice comes back after the app starts again. */
    suspend fun shown() {
        dismissed.value = true
        try {
            status.markNoticeShown()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Not recorded: the server still says it is due.
        }
    }

    private suspend fun dueNames(): List<String>? =
        try {
            status
                .load()
                .takeIf { it.childWithoutControl && it.sharing == OwnSharing.On && !it.noticeShown }
                ?.viewers
                ?.filter { it.role == MemberRole.Parent }
                ?.map { it.displayName }
                ?.takeIf { it.isNotEmpty() }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Due again the next time the service starts.
            null
        }
}
