package com.nothomealone.location.phone

import kotlinx.coroutines.flow.MutableStateFlow

/** The phone's Location, on and allowed until a test says otherwise. */
class FakePhoneLocationMonitor : PhoneLocationMonitor {
    override val state = MutableStateFlow(PhoneLocationState.Ok)
}
