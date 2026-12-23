package com.nothomealone.profile

import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_avatar_storage_full
import com.nothomealone.resources.accounts_profile_avatar_too_large
import com.nothomealone.resources.accounts_profile_avatar_unusable_generic
import com.nothomealone.resources.accounts_profile_avatar_unusable_not_own_upload
import com.nothomealone.resources.accounts_profile_avatar_unusable_too_many_pixels
import com.nothomealone.resources.accounts_profile_avatar_unusable_unsupported_type
import com.nothomealone.resources.accounts_profile_delete_account_last_admin
import com.nothomealone.resources.accounts_profile_email_link_not_set
import com.nothomealone.resources.accounts_profile_email_link_sent
import com.nothomealone.resources.accounts_profile_email_rate_limited
import com.nothomealone.resources.accounts_profile_email_sending_failed
import com.nothomealone.resources.accounts_profile_mobile_birthday_removed
import com.nothomealone.resources.accounts_profile_mobile_birthday_saved
import com.nothomealone.resources.accounts_profile_mobile_delete_failed
import com.nothomealone.resources.accounts_profile_mobile_name_saved
import com.nothomealone.resources.accounts_profile_mobile_photo_removed
import com.nothomealone.resources.accounts_profile_mobile_photo_saved
import com.nothomealone.resources.accounts_profile_mobile_photo_unreadable
import com.nothomealone.resources.accounts_profile_mobile_save_failed
import com.nothomealone.resources.accounts_profile_mobile_saved
import com.nothomealone.resources.accounts_profile_mobile_upload_failed
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString

/** What the profile's snackbar says for [notice]; a refused photo says each reason in the web's words. */
internal suspend fun profileNoticeText(notice: ProfileNotice): String =
    when (notice) {
        ProfileNotice.Saved -> {
            getString(Res.string.accounts_profile_mobile_saved)
        }

        ProfileNotice.NameSaved -> {
            getString(Res.string.accounts_profile_mobile_name_saved)
        }

        ProfileNotice.BirthdaySaved -> {
            getString(Res.string.accounts_profile_mobile_birthday_saved)
        }

        ProfileNotice.BirthdayRemoved -> {
            getString(Res.string.accounts_profile_mobile_birthday_removed)
        }

        ProfileNotice.PhotoSaved -> {
            getString(Res.string.accounts_profile_mobile_photo_saved)
        }

        ProfileNotice.PhotoRemoved -> {
            getString(Res.string.accounts_profile_mobile_photo_removed)
        }

        ProfileNotice.LastAdmin -> {
            getString(Res.string.accounts_profile_delete_account_last_admin)
        }

        ProfileNotice.DeleteFailed -> {
            getString(Res.string.accounts_profile_mobile_delete_failed)
        }

        ProfileNotice.SaveFailed -> {
            getString(Res.string.accounts_profile_mobile_save_failed)
        }

        ProfileNotice.PhotoUnreadable -> {
            getString(Res.string.accounts_profile_mobile_photo_unreadable)
        }

        is ProfileNotice.PhotoRefused -> {
            if (notice.reasons.isEmpty()) {
                getString(Res.string.accounts_profile_avatar_unusable_generic)
            } else {
                notice.reasons.map { getString(refusalText(it)) }.joinToString(" ")
            }
        }

        ProfileNotice.PhotoTooLarge -> {
            getString(Res.string.accounts_profile_avatar_too_large)
        }

        ProfileNotice.StorageNearlyFull -> {
            getString(Res.string.accounts_profile_avatar_storage_full)
        }

        ProfileNotice.UploadFailed -> {
            getString(Res.string.accounts_profile_mobile_upload_failed)
        }

        is ProfileNotice.EmailLinkSent -> {
            getString(Res.string.accounts_profile_email_link_sent, notice.address)
        }

        is ProfileNotice.EmailNotSet -> {
            getString(Res.string.accounts_profile_email_link_not_set, notice.address)
        }

        is ProfileNotice.EmailSendingFailed -> {
            getString(Res.string.accounts_profile_email_sending_failed, notice.address)
        }

        ProfileNotice.EmailRateLimited -> {
            getString(Res.string.accounts_profile_email_rate_limited)
        }
    }

private fun refusalText(refusal: AvatarRefusal): StringResource =
    when (refusal) {
        AvatarRefusal.NotOwnUpload -> Res.string.accounts_profile_avatar_unusable_not_own_upload
        AvatarRefusal.UnsupportedType -> Res.string.accounts_profile_avatar_unusable_unsupported_type
        AvatarRefusal.TooManyPixels -> Res.string.accounts_profile_avatar_unusable_too_many_pixels
    }
