package com.nothomealone.auth

/**
 * `GET /api/v1/session`'s answer for a signed-in parent named Anna of the Nowak family, an admin unless [isAdmin]
 * says not, who has her second step and recovery codes unless the flags say not, in blue unless she picked a
 * [customColour] (as JSON).
 */
fun signedInSessionJson(
    id: String = "m1",
    isAdmin: Boolean = true,
    secondFactorEnrolmentRequired: Boolean = false,
    recoveryCodesRequired: Boolean = false,
    customColour: String = "null",
) = """
    {"signedIn":true,
     "member":{"id":"$id","username":"anna","displayName":"Anna","role":"parent","isAdmin":$isAdmin,"language":"pl",
       "colour":"blue","customColour":$customColour,"avatarUrl":null,"passwordChangeRequired":false,
       "secondFactorEnrolmentRequired":$secondFactorEnrolmentRequired,"recoveryCodesRequired":$recoveryCodesRequired},
     "sharedDevice":false,"recentSignInUntil":"2026-12-16T10:00:00Z",
     "family":{"name":"Nowak","timeZone":"Europe/Warsaw"}}
    """.trimIndent()
