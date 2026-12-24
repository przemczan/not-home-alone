package com.nothomealone.admin.member

import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.MemberSection
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.MemberPermission
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.mayManage
import com.nothomealone.admin.mayMarkAdmin
import com.nothomealone.admin.memberSections
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.profile.CropState
import com.nothomealone.profile.PendingPhoto
import com.nothomealone.settings.signinmethods.data.SsoLinkItem

/**
 * A member's page as [MemberViewModel] holds it: the member as the family's list has them, what the viewer may do there
 * by [memberSections], and what is being edited or asked.
 */
data class MemberUiState(
    val viewer: SignedInMember? = null,
    /** The member, from the family's list; content of null when they aren't in the family (any more). */
    val member: LoadState<AdminMember?> = LoadState.Loading,
    val permissions: LoadState<List<MemberPermission>> = LoadState.Loading,
    val ssoLinks: LoadState<List<SsoLinkItem>> = LoadState.Loading,
    /** The profile being edited, while its form is open. */
    val profileForm: MemberProfileForm? = null,
    val crop: CropState? = null,
    val pendingPhoto: PendingPhoto? = null,
    /** The set-up link just made, until its panel closes. */
    val issued: IssuedLinkShown? = null,
    /** The one-time password being chosen, while its form is open. */
    val oneTimePassword: OneTimePasswordForm? = null,
    /** The question before a change that can't be undone, until that is made. */
    val confirming: MemberConfirmation? = null,
    /** The changes on their way to the server, whose buttons wait meanwhile. */
    val working: Set<MemberWork> = emptySet(),
    val offline: Boolean = false,
) {
    /** The member once loaded and still in the family. */
    val loadedMember: AdminMember? get() = (member as? LoadState.Content)?.data

    /** The member isn't in the family, or never was. */
    val notFound: Boolean get() = member is LoadState.Content && member.data == null

    val isSelf: Boolean get() = viewer != null && viewer.id == loadedMember?.id

    /** What the viewer may act in; empty, [pointer] says what there is instead. */
    val sections: List<MemberSection> get() = ifBothKnown(emptyList(), ::memberSections)

    /** Disabling and removing are offered, as [mayManage] says. */
    val manages: Boolean get() = ifBothKnown(false, ::mayManage)

    /** Admin rights are offered, as [mayMarkAdmin] says. */
    val marksAdmin: Boolean get() = ifBothKnown(false, ::mayMarkAdmin)

    /** What the page says when the viewer can't change the member there. */
    val pointer: MemberPointer?
        get() =
            when {
                loadedMember == null || MemberSection.Profile in sections -> null
                isSelf -> MemberPointer.OwnAccount
                else -> MemberPointer.NothingToChange
            }

    /** The new photo while it uploads, and after until the member shows the one that replaced it, as JPEG bytes. */
    val pendingPhotoJpeg: ByteArray?
        get() {
            val pending = pendingPhoto ?: return null
            return pending.jpeg.takeIf { pending.uploading || loadedMember?.avatarUrl == pending.replacing }
        }

    val hasPhoto: Boolean get() = pendingPhotoJpeg != null || loadedMember?.avatarUrl != null

    val loadedPermissions: List<MemberPermission> get() = (permissions as? LoadState.Content)?.data.orEmpty()

    fun permissionOn(moduleKey: String): MemberPermission? = loadedPermissions.find { it.moduleKey == moduleKey }

    /** What makes every permission the usual one for the member's role; empty when they all are. */
    val changesToUsual: Map<String, ModulePermission>
        get() = loadedPermissions.filter { it.permission != it.roleDefault }.associate { it.moduleKey to it.roleDefault }

    /** What the status line speaks of: the member, or what else of them couldn't be loaded again when only that is old. */
    val loaded: LoadState<*>
        get() {
            if ((member as? LoadState.Content)?.staleError != null) return member
            return listOf(permissions, ssoLinks).firstOrNull { (it as? LoadState.Content)?.staleError != null } ?: member
        }

    private fun <T> ifBothKnown(
        otherwise: T,
        rule: (SignedInMember, AdminMember) -> T,
    ): T {
        val viewer = viewer ?: return otherwise
        val member = loadedMember ?: return otherwise
        return rule(viewer, member)
    }
}

/** What a viewer who can't change the member sees. */
enum class MemberPointer {
    /** Their own profile, password and devices are in Settings. */
    OwnAccount,

    /** A Parent on another Parent. */
    NothingToChange,
}

/** A question before a change that can't be undone, and the [work] it asks about. */
sealed interface MemberConfirmation {
    val work: MemberWork

    data class Unlink(
        val link: SsoLinkItem,
    ) : MemberConfirmation {
        override val work get() = MemberWork.Unlink
    }

    /** Signing the member out on every device. */
    data object EndSessions : MemberConfirmation {
        override val work get() = MemberWork.EndSessions
    }

    data object Remove : MemberConfirmation {
        override val work get() = MemberWork.Remove
    }

    /** An admin on their own page: only another admin can make them one again. */
    data object StopBeingAdmin : MemberConfirmation {
        override val work get() = MemberWork.Admin
    }
}

/** A change on its way to the server. */
enum class MemberWork { Permissions, SetupLink, Admin, Disabled, EndSessions, Remove, Unlink }
