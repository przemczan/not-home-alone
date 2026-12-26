package com.nothomealone.members

import com.nothomealone.text.foldForSearch
import com.nothomealone.today.greetingName

/**
 * Those still in the family who go by [name], in full or by their first name, ignoring case and accents as the server
 * does when it looks for who a sentence names.
 */
fun List<Member>.namesakesOf(name: String): List<Member> {
    val wanted = foldForSearch(name.trim())
    return filter { member ->
        member.state != MemberState.Removed &&
            (foldForSearch(member.displayName.trim()) == wanted || foldForSearch(greetingName(member.displayName)) == wanted)
    }
}
