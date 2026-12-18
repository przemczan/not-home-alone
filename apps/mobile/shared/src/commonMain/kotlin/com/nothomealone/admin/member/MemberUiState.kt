package com.nothomealone.admin.member

import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.MemberTab
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.MemberPermission
import com.nothomealone.admin.data.MemberProfile
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.mayManage
import com.nothomealone.admin.mayMarkAdmin
import com.nothomealone.admin.memberTabs
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.profile.Birthday
import com.nothomealone.profile.CropState
import com.nothomealone.profile.PendingPhoto
import com.nothomealone.profile.ProfileNotice
import com.nothomealone.settings.signinmethods.data.PasswordRejection
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.passwordLengthRejection

/**
 * A member's page (designs 14.4–14.6, 14.12 and 14.13) as [MemberViewModel] holds it: the member as the family's
 * list has them, the tabs [memberTabs] gives the viewer, each tab's data, and what is being edited or asked.
 */
data class MemberUiState(
    val viewer: SignedInMember? = null,
    /** The member, from the family's list; content of null when they aren't in the family (any more): 11.14. */
    val member: LoadState<AdminMember?> = LoadState.Loading,
    /** The chip chosen; null for the first. */
    val chosenTab: MemberTab? = null,
    val profile: LoadState<MemberProfile> = LoadState.Loading,
    val profileForm: MemberProfileForm? = null,
    val crop: CropState? = null,
    val pendingPhoto: PendingPhoto? = null,
    val permissions: LoadState<List<MemberPermission>> = LoadState.Loading,
    /**
     * The permissions picked and not saved, by module key, as picked: the permissions loaded since may list a
     * module no more, or hold the same value, so [permissionChanges] says which still count.
     */
    val permissionDraft: Map<String, ModulePermission> = emptyMap(),
    val savingPermissions: Boolean = false,
    val ssoLinks: LoadState<List<SsoLinkItem>> = LoadState.Loading,
    /** 14.9, while a set-up link shows. */
    val issued: IssuedLinkShown? = null,
    /** "Set one-time password"'s sheet, while open. */
    val oneTimePassword: OneTimePasswordForm? = null,
    /** The dialog asking before a change, while open. */
    val confirming: MemberConfirmation? = null,
    /** The changes on their way to the server, whose buttons wait meanwhile. */
    val working: Set<MemberWork> = emptySet(),
    /** Where the server's avatar URLs are relative to; null while not signed in. */
    val serverOrigin: String? = null,
) {
    /** The member once loaded and still in the family. */
    val loadedMember: AdminMember? get() = (member as? LoadState.Content)?.data

    /** 11.14: the member isn't in the family, or never was. */
    val notFound: Boolean get() = member is LoadState.Content && member.data == null

    val isSelf: Boolean get() = viewer != null && viewer.id == loadedMember?.id

    /** The chips, in the web's order; empty, [pointer] says what there is instead. */
    val tabs: List<MemberTab>
        get() {
            val viewer = viewer ?: return emptyList()
            val member = loadedMember ?: return emptyList()
            return memberTabs(viewer, member)
        }

    val shownTab: MemberTab? get() = chosenTab?.takeIf { it in tabs } ?: tabs.firstOrNull()

    /** Access offers Disable and Remove: the viewer manages the member, as [mayManage] says. */
    val manages: Boolean
        get() {
            val viewer = viewer ?: return false
            val member = loadedMember ?: return false
            return mayManage(viewer, member)
        }

    /** Access offers "Admin rights", as [mayMarkAdmin] says. */
    val marksAdmin: Boolean
        get() {
            val viewer = viewer ?: return false
            val member = loadedMember ?: return false
            return mayMarkAdmin(viewer, member)
        }

    /** What the page says when the viewer has no tab here. */
    val pointer: MemberPointer?
        get() =
            when {
                loadedMember == null || tabs.isNotEmpty() -> null
                isSelf -> MemberPointer.OwnAccount
                else -> MemberPointer.NothingToChange
            }

    val loadedProfile: MemberProfile? get() = (profile as? LoadState.Content)?.data

    /** "Save changes" in the top bar shows on Profile. */
    val showsSaveChanges: Boolean get() = shownTab == MemberTab.Profile

    val hasUnsavedProfile: Boolean
        get() {
            val saved = loadedProfile?.member ?: return false
            return profileForm?.differsFrom(saved) == true
        }

    val canSaveProfile: Boolean get() = hasUnsavedProfile && profileForm?.valid == true && profileForm.saving.not()

    /** The new photo while it uploads, and after until the profile shows the avatar that replaced it, as JPEG bytes. */
    val pendingPhotoJpeg: ByteArray?
        get() {
            val pending = pendingPhoto ?: return null
            return pending.jpeg.takeIf { pending.uploading || loadedProfile?.member?.avatarUrl == pending.replacing }
        }

    private val loadedPermissions: List<MemberPermission> get() = (permissions as? LoadState.Content)?.data.orEmpty()

    /**
     * What "Save permissions" sends, as the web's Permissions works it out: the picks of the modules listed now
     * that differ from what is saved.
     */
    val permissionChanges: Map<String, ModulePermission>
        get() =
            loadedPermissions
                .mapNotNull { saved ->
                    permissionDraft[saved.moduleKey]?.takeIf { it != saved.permission }?.let { saved.moduleKey to it }
                }.toMap()

    val permissionRows: List<PermissionRow>
        get() {
            val changes = permissionChanges
            return loadedPermissions.map { permission ->
                PermissionRow(
                    moduleKey = permission.moduleKey,
                    permission = changes[permission.moduleKey] ?: permission.permission,
                    roleDefault = permission.roleDefault,
                    unsaved = permission.moduleKey in changes,
                )
            }
        }

    /** "N changes not saved". */
    val unsavedPermissions: Int get() = permissionChanges.size

    /** Back asks first while any tab holds changes not saved. */
    val hasUnsavedChanges: Boolean get() = hasUnsavedProfile || unsavedPermissions > 0
}

/** What a viewer without a tab on the page sees (design 14.4). */
enum class MemberPointer {
    /** "Your own profile, password and sessions are on your account pages." with "Open your account". */
    OwnAccount,

    /** A Parent on another Parent: "There's nothing you can change for this member." */
    NothingToChange,
}

/** Profile as edited (design 14.4): saved together with "Save changes". */
data class MemberProfileForm(
    val displayName: String,
    val username: String,
    val colour: String,
    val birthday: Birthday?,
    val saving: Boolean = false,
    /** `username-taken` for the username as it is. */
    val usernameTaken: Boolean = false,
) {
    val displayNameValid: Boolean get() = displayName.trim().length in 1..DISPLAY_NAME_MAX_LENGTH

    val usernameValid: Boolean
        get() = username.trim().length in USERNAME_MIN_LENGTH..USERNAME_MAX_LENGTH && USERNAME_PATTERN.matches(username.trim())

    val valid: Boolean get() = displayNameValid && usernameValid && !usernameTaken

    fun differsFrom(member: AdminMember): Boolean =
        displayName.trim() != member.displayName ||
            username.trim() != member.username ||
            colour != member.colour ||
            birthday != member.birthday

    companion object {
        /** The contracts' limits (packages/contracts/src/accounts.ts). */
        const val DISPLAY_NAME_MAX_LENGTH = 60
        const val USERNAME_MIN_LENGTH = 3
        const val USERNAME_MAX_LENGTH = 32
        private val USERNAME_PATTERN = Regex("^[A-Za-z0-9._-]+$")

        fun of(member: AdminMember): MemberProfileForm =
            MemberProfileForm(
                displayName = member.displayName,
                username = member.username,
                colour = member.colour,
                birthday = member.birthday,
            )
    }
}

/** One module's row on Permissions (design 14.5). */
data class PermissionRow(
    val moduleKey: String,
    /** As picked, saved or not. */
    val permission: ModulePermission,
    val roleDefault: ModulePermission,
    /** Picked and not saved yet: the row is tinted. */
    val unsaved: Boolean,
) {
    /** "Differs from default", with "Reset to default". */
    val differs: Boolean get() = permission != roleDefault
}

/** "Set one-time password"'s sheet: the password chosen, then, once set, shown this once to copy. */
data class OneTimePasswordForm(
    val password: String = "",
    val submitting: Boolean = false,
    /** Submitted once, so the length's error shows. */
    val checked: Boolean = false,
    /** What the server said of the password as it is. */
    val rejections: Set<PasswordRejection> = emptySet(),
    /** Set: the sheet shows the password with Copy, and it is forgotten when the sheet closes. */
    val set: Boolean = false,
) {
    val lengthRejection: PasswordRejection? get() = passwordLengthRejection(password)

    /** The reasons shown under the field. */
    val shownRejections: Set<PasswordRejection>
        get() = if (checked) rejections + setOfNotNull(lengthRejection) else rejections
}

/** A dialog that asks before a change. */
sealed interface MemberConfirmation {
    /** "Unlink {{name}} from {{provider}}?" */
    data class Unlink(
        val link: SsoLinkItem,
    ) : MemberConfirmation

    /** "End all sessions". */
    data object EndSessions : MemberConfirmation

    /** 14.13, "Remove {{name}} from the family?" */
    data object Remove : MemberConfirmation

    /** "Stop being an admin?", an admin on their own row. */
    data object StopBeingAdmin : MemberConfirmation
}

/** A change on its way to the server. */
enum class MemberWork { SetupLink, Admin, Disabled, EndSessions, Remove, Unlink }

/** A snackbar on a member's page. */
sealed interface MemberNotice {
    data object ProfileSaved : MemberNotice

    /** "Saved the permissions." */
    data object PermissionsSaved : MemberNotice

    /** "Made {{name}} an admin." or "Removed {{name}} as admin.", with Undo unless it is the Undo. */
    data class AdminChanged(
        val name: String,
        val isAdmin: Boolean,
        val undoable: Boolean,
    ) : MemberNotice

    /** "Stopped being an admin." */
    data object StoppedBeingAdmin : MemberNotice

    /** "Disabled {{name}}'s account." or "Enabled {{name}}'s account.", with Undo unless it is the Undo. */
    data class DisabledChanged(
        val name: String,
        val disabled: Boolean,
        val undoable: Boolean,
    ) : MemberNotice

    /** "Ended {{count}} sessions." */
    data class SessionsEnded(
        val count: Int,
    ) : MemberNotice

    /** "Unlinked {{name}} from {{provider}}." */
    data class Unlinked(
        val name: String,
        val provider: String,
    ) : MemberNotice

    /** A photo refused, or failed, as the own profile says it (design 4.3). */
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
