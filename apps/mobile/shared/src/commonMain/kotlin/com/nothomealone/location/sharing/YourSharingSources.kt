package com.nothomealone.location.sharing

import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.SharingChange
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.modules.ModulePermission
import kotlin.time.Instant

/** What the member's own sharing is read from, once each is in. */
internal data class YourSharingSources(
    val settings: LoadState<SharingSettings>,
    val members: LoadState<List<Member>>,
    val session: SessionState,
    val permission: ModulePermission?,
) {
    /**
     * The member's sharing at [now], with [saving] shown as made; loading until the settings, the family and the
     * session are in, and failing as the first of them that failed.
     */
    fun yourSharing(
        now: Instant,
        saving: SharingChange? = null,
    ): LoadState<YourSharing> {
        val me = (session as? SessionState.SignedIn)?.member
        return when {
            settings is LoadState.Error -> {
                LoadState.Error(settings.cause)
            }

            members is LoadState.Error -> {
                LoadState.Error(members.cause)
            }

            settings is LoadState.Content && members is LoadState.Content && me != null -> {
                val yours =
                    YourSharing(
                        me = me,
                        settings = settings.data,
                        others =
                            members.data.filter {
                                it.id != me.id && it.state != MemberState.Removed && it.id in settings.data.membersWithAccess
                            },
                        canEdit = permission != ModulePermission.View,
                        now = now,
                    )
                LoadState.Content(saving?.let(yours::with) ?: yours, settings.loadedAt, settings.staleError)
            }

            else -> {
                LoadState.Loading
            }
        }
    }
}
