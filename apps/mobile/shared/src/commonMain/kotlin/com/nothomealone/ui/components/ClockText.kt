package com.nothomealone.ui.components

import kotlinx.datetime.LocalTime

/** [time] as `08:30`, as the app writes a time everywhere. */
internal fun clockText(time: LocalTime): String = "${time.hour.toString().padStart(2, '0')}:${time.minute.toString().padStart(2, '0')}"
