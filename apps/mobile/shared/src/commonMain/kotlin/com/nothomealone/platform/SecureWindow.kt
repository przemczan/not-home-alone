package com.nothomealone.platform

import androidx.compose.runtime.Composable

/**
 * Keeps what is shown out of screenshots, screen recordings and the Recents preview while this is in the
 * composition, as the recovery codes and an authenticator app's setup key do, and
 * lets the window go on leaving.
 */
@Composable
internal expect fun SecureWindow()
