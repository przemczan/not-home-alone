package com.nothomealone.profile

import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_avatar_remove
import com.nothomealone.resources.accounts_profile_birthday_label
import com.nothomealone.resources.accounts_profile_delete_account_row_title
import com.nothomealone.resources.accounts_profile_email_title
import com.nothomealone.resources.accounts_profile_language_label
import com.nothomealone.resources.accounts_profile_mobile_name
import com.nothomealone.resources.accounts_profile_mobile_photo_and_colour
import com.nothomealone.resources.accounts_profile_time_zone_label
import com.nothomealone.resources.common_account_menu_profile
import com.nothomealone.resources.common_colours_custom
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_languages
import com.nothomealone.resources.ic_mail
import com.nothomealone.resources.ic_palette
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_user
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/** What Profile opens from its dock, as its row and its panel name it. */
internal enum class ProfilePanel(
    val title: StringResource,
    val icon: DrawableResource,
) {
    Options(Res.string.common_account_menu_profile, Res.drawable.ic_user),
    Photo(Res.string.accounts_profile_mobile_photo_and_colour, Res.drawable.ic_image),

    /** Asks over [Photo], as the photo can't be brought back. */
    RemovePhoto(Res.string.accounts_profile_avatar_remove, Res.drawable.ic_trash_2),

    /** Opens over [Photo], and returns to it. */
    Colour(Res.string.common_colours_custom, Res.drawable.ic_palette),
    Name(Res.string.accounts_profile_mobile_name, Res.drawable.ic_user),
    Birthday(Res.string.accounts_profile_birthday_label, Res.drawable.ic_cake),

    /** Only while an address waits to be confirmed: anything else about the email is on the web. */
    Email(Res.string.accounts_profile_email_title, Res.drawable.ic_mail),
    Language(Res.string.accounts_profile_language_label, Res.drawable.ic_languages),
    TimeZone(Res.string.accounts_profile_time_zone_label, Res.drawable.ic_globe),
    DeleteAccount(Res.string.accounts_profile_delete_account_row_title, Res.drawable.ic_trash_2),
    ;

    companion object {
        /** The settings "Find a setting" finds from Settings, and opens Profile on. */
        val findable: List<ProfilePanel> = listOf(Photo, Name, Birthday, Email, Language, TimeZone)
    }
}
