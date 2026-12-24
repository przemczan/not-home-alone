package com.nothomealone.documents.ui

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_expiry_in_days
import com.nothomealone.resources.documents_expiry_today
import com.nothomealone.resources.documents_expiry_tomorrow
import kotlinx.datetime.LocalDate
import kotlinx.datetime.daysUntil
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** How long is left until [expiresOn], a day from [today] on: "Expires in 12 days". */
@Composable
internal fun timeLeftText(
    expiresOn: LocalDate,
    today: LocalDate,
): String =
    when (val days = today.daysUntil(expiresOn)) {
        0 -> stringResource(Res.string.documents_expiry_today)
        1 -> stringResource(Res.string.documents_expiry_tomorrow)
        else -> pluralStringResource(Res.plurals.documents_expiry_in_days, days, days)
    }
