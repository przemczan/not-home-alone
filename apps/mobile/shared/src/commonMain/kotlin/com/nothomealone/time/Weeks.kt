package com.nothomealone.time

import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.minus
import kotlinx.datetime.plus

// Weeks start on Monday, in the calendar's views and Tasks' This week alike.

private const val DAYS_IN_WEEK = 7

/** The Monday of [date]'s week. */
fun weekStart(date: LocalDate): LocalDate = date.minus(date.dayOfWeek.isoDayNumber - DayOfWeek.MONDAY.isoDayNumber, DateTimeUnit.DAY)

/** The Sunday ending [date]'s week. */
fun weekEnd(date: LocalDate): LocalDate = weekStart(date).plus(DAYS_IN_WEEK - 1, DateTimeUnit.DAY)
