package com.nothomealone.shell

import androidx.compose.runtime.compositionLocalOf
import com.nothomealone.auth.SignedInMember

/** The member the shell is signed in as, for a screen that shows more or less by who looks at it. */
val LocalSignedInMember = compositionLocalOf<SignedInMember> { error("Only a screen inside the shell has a signed-in member") }
