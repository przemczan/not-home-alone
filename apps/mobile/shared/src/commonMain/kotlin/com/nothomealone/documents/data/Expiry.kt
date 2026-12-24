package com.nothomealone.documents.data

import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.minus
import kotlinx.datetime.plus

private val ONE_MONTH = DatePeriod(months = 1)

/** Where a document stands on a day (docs/documents/spec.md, Expiring soon and expired). */
enum class ExpiryState {
    NoDate,
    Later,

    /** From a month before its date to the date itself. */
    Soon,

    /** For a month after its date. */
    Expired,
    LongExpired,
    ;

    /** Whether Renew leads over Edit. */
    val isDue: Boolean get() = this == Soon || this == Expired || this == LongExpired
}

/** A month before 31 March is 28 February, that month's last day, as the server counts it. */
fun expiryStateOf(
    expiresOn: LocalDate?,
    today: LocalDate,
): ExpiryState =
    when {
        expiresOn == null -> ExpiryState.NoDate
        expiresOn < today -> if (expiresOn + ONE_MONTH < today) ExpiryState.LongExpired else ExpiryState.Expired
        expiresOn - ONE_MONTH <= today -> ExpiryState.Soon
        else -> ExpiryState.Later
    }

/** The list's groups, in its order. */
enum class ExpiryGroup { Soon, Later, NoDate, LongExpired }

/**
 * The documents in their groups, each keeping the server's order; one expired within the last month is with those
 * that expire soon. A group with no document is left out.
 */
fun groupByExpiry(
    documents: List<DocumentSummary>,
    today: LocalDate,
): Map<ExpiryGroup, List<DocumentSummary>> {
    val groups =
        documents.groupBy {
            when (expiryStateOf(it.expiresOn, today)) {
                ExpiryState.Soon, ExpiryState.Expired -> ExpiryGroup.Soon
                ExpiryState.Later -> ExpiryGroup.Later
                ExpiryState.NoDate -> ExpiryGroup.NoDate
                ExpiryState.LongExpired -> ExpiryGroup.LongExpired
            }
        }
    return ExpiryGroup.entries.mapNotNull { group -> groups[group]?.let { group to it } }.toMap()
}
