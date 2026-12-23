package com.nothomealone.admin.member

import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.modules.moduleLabel
import com.nothomealone.profile.ProfileNotice
import com.nothomealone.profile.profileNoticeText
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_errors_forbidden
import com.nothomealone.resources.accounts_member_errors_last_admin
import com.nothomealone.resources.accounts_member_errors_module_not_found
import com.nothomealone.resources.accounts_member_errors_not_found
import com.nothomealone.resources.accounts_member_mobile_account_disabled
import com.nothomealone.resources.accounts_member_mobile_account_enabled
import com.nothomealone.resources.accounts_member_mobile_no_longer_admin
import com.nothomealone.resources.accounts_member_mobile_now_admin
import com.nothomealone.resources.accounts_member_mobile_password_set
import com.nothomealone.resources.accounts_member_mobile_permission_saved
import com.nothomealone.resources.accounts_member_mobile_permissions_undone
import com.nothomealone.resources.accounts_member_mobile_saved
import com.nothomealone.resources.accounts_member_mobile_signed_out
import com.nothomealone.resources.accounts_member_mobile_unlinked
import com.nothomealone.resources.accounts_member_mobile_usual_are_back
import com.nothomealone.resources.accounts_member_sso_links_only_method
import com.nothomealone.resources.accounts_member_unmark_self_done
import com.nothomealone.resources.accounts_members_mobile_link_copied
import com.nothomealone.settings.failureText
import org.jetbrains.compose.resources.getString

/** A snackbar on a member's page. */
sealed interface MemberNotice {
    /** It can be taken back with Undo; never the Undo itself. */
    val undoable: Boolean get() = false

    data class ProfileSaved(
        val name: String,
    ) : MemberNotice

    /** The member's permission on one module, which was [before]. */
    data class PermissionSaved(
        val name: String,
        val moduleKey: String,
        val before: ModulePermission,
    ) : MemberNotice {
        override val undoable get() = true
    }

    /** Every permission is the usual one for the role again; those changed were [before]. */
    data class UsualPermissions(
        val before: Map<String, ModulePermission>,
    ) : MemberNotice {
        override val undoable get() = true
    }

    /** A change of the permissions was taken back. */
    data object PermissionsUndone : MemberNotice

    data class AdminChanged(
        val name: String,
        val isAdmin: Boolean,
        override val undoable: Boolean,
    ) : MemberNotice

    /** The viewer's own admin rights. */
    data object StoppedBeingAdmin : MemberNotice

    data class DisabledChanged(
        val name: String,
        val disabled: Boolean,
        override val undoable: Boolean,
    ) : MemberNotice

    /** The link was copied, where Android doesn't say so itself. */
    data object LinkCopied : MemberNotice

    data class PasswordSet(
        val name: String,
    ) : MemberNotice

    data class SessionsEnded(
        val name: String,
    ) : MemberNotice

    data class Unlinked(
        val provider: String,
    ) : MemberNotice

    /** A photo saved, removed, refused or failed, as the own profile says it. */
    data class Photo(
        val notice: ProfileNotice,
    ) : MemberNotice

    /** A refusal the page explains in the web's words. */
    data class Refused(
        val refusal: MemberRefusal,
    ) : MemberNotice

    /** The server refused otherwise, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : MemberNotice
}

/** Why the server refused a change on the page, said as the web says it (`accounts.member.errors`). */
sealed interface MemberRefusal {
    data object Forbidden : MemberRefusal

    /** The member is no longer in the family. */
    data object NotFound : MemberRefusal

    data object LastAdmin : MemberRefusal

    data object ModuleNotFound : MemberRefusal

    /** Unlinking the member's only way of signing in. */
    data class OnlySignInMethod(
        val name: String,
    ) : MemberRefusal
}

/** What the screen says of [notice]. */
internal suspend fun memberNoticeText(notice: MemberNotice): String =
    when (notice) {
        is MemberNotice.ProfileSaved -> {
            getString(Res.string.accounts_member_mobile_saved, notice.name)
        }

        is MemberNotice.PermissionSaved -> {
            val module = moduleLabel(notice.moduleKey).name?.let { getString(it) } ?: notice.moduleKey
            getString(Res.string.accounts_member_mobile_permission_saved, module, notice.name)
        }

        is MemberNotice.UsualPermissions -> {
            getString(Res.string.accounts_member_mobile_usual_are_back)
        }

        MemberNotice.PermissionsUndone -> {
            getString(Res.string.accounts_member_mobile_permissions_undone)
        }

        is MemberNotice.AdminChanged -> {
            when (notice.isAdmin) {
                true -> getString(Res.string.accounts_member_mobile_now_admin, notice.name)
                false -> getString(Res.string.accounts_member_mobile_no_longer_admin, notice.name)
            }
        }

        MemberNotice.StoppedBeingAdmin -> {
            getString(Res.string.accounts_member_unmark_self_done)
        }

        is MemberNotice.DisabledChanged -> {
            when (notice.disabled) {
                true -> getString(Res.string.accounts_member_mobile_account_disabled, notice.name)
                false -> getString(Res.string.accounts_member_mobile_account_enabled, notice.name)
            }
        }

        MemberNotice.LinkCopied -> {
            getString(Res.string.accounts_members_mobile_link_copied)
        }

        is MemberNotice.PasswordSet -> {
            getString(Res.string.accounts_member_mobile_password_set, notice.name)
        }

        is MemberNotice.SessionsEnded -> {
            getString(Res.string.accounts_member_mobile_signed_out, notice.name)
        }

        is MemberNotice.Unlinked -> {
            getString(Res.string.accounts_member_mobile_unlinked, notice.provider)
        }

        is MemberNotice.Photo -> {
            profileNoticeText(notice.notice)
        }

        is MemberNotice.Refused -> {
            refusalText(notice.refusal)
        }

        is MemberNotice.Failed -> {
            getString(failureText(notice.cause))
        }
    }

private suspend fun refusalText(refusal: MemberRefusal): String =
    when (refusal) {
        MemberRefusal.Forbidden -> getString(Res.string.accounts_member_errors_forbidden)
        MemberRefusal.NotFound -> getString(Res.string.accounts_member_errors_not_found)
        MemberRefusal.LastAdmin -> getString(Res.string.accounts_member_errors_last_admin)
        MemberRefusal.ModuleNotFound -> getString(Res.string.accounts_member_errors_module_not_found)
        is MemberRefusal.OnlySignInMethod -> getString(Res.string.accounts_member_sso_links_only_method, refusal.name)
    }
