package com.nothomealone.data.api

/**
 * A change to a field the server can also clear: to [value], or to none when it is null. A change route reads a
 * field left out as "stays as it is" and an explicit null as "cleared", so a module's changes hold a nullable
 * [FieldChange] per such field.
 */
data class FieldChange<out T : Any>(
    val value: T?,
)
