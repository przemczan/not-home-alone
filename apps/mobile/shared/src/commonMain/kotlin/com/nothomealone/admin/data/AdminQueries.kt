package com.nothomealone.admin.data

/**
 * The QueryCache keys of the admin screens, in memory only, under [ROOT]. Members and invitations have no live
 * event, so their screens load them again on pull to refresh and on return (docs/mobile-app/spec.md › What the
 * admin screens rely on); `module-switched` loads [MODULES] and [PERMISSIONS] again.
 */
object AdminQueries {
    const val ROOT = "admin"

    /** Every member, as Members (14.1) always asks the server for. */
    const val MEMBERS = "$ROOT/members"

    const val INVITATIONS = "$ROOT/invitations"

    const val MODULES = "$ROOT/modules"

    const val FAMILY = "$ROOT/family"

    /** Under it, each member's own keys: [memberProfile] and [memberSsoLinks]. */
    const val MEMBER = "$ROOT/member"

    /**
     * Every member's permissions, each under [memberPermissions], apart from the member's other keys: a module
     * switched on or off adds it to or drops it from every member's list, so `module-switched` loads them all again.
     */
    const val PERMISSIONS = "$ROOT/permissions"

    fun memberProfile(memberId: String): String = "$MEMBER/$memberId/profile"

    fun memberSsoLinks(memberId: String): String = "$MEMBER/$memberId/sso-links"

    fun memberPermissions(memberId: String): String = "$PERMISSIONS/$memberId"
}
