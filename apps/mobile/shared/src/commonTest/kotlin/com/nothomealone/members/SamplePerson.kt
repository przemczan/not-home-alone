package com.nothomealone.members

import com.nothomealone.auth.MemberRole

/** The people in the screenshots, the store's too: each keeps one colour on every screen. */
enum class SamplePerson(
    val colour: String,
) {
    Anna("teal"),
    Tomek("blue"),
    Jan("green"),
    Ola("pink"),
    Ewa("violet"),
    Kuba("orange"),
    ;

    /** This person as a [Member], with the [id] the fixture's own records use. */
    fun member(
        id: String,
        displayName: String = name,
        role: MemberRole? = null,
        state: MemberState = MemberState.Active,
    ): Member = Member(id = id, displayName = displayName, colour = colour, avatarUrl = null, state = state, role = role)
}
