package com.nothomealone.profile

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_birthday_delete
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import org.jetbrains.compose.resources.stringResource

/**
 * The birthday on three wheels, whose year may be left out, starting from [birthday]. The wide button [saves][save] it,
 * and with one set there is a way to remove it. A picker over a form gives what was chosen back to the form, so it
 * doesn't ask before it closes: [asksToDiscard] is false.
 */
@Composable
internal fun birthdayPanel(
    birthday: Birthday?,
    currentYear: Int,
    save: String,
    hint: String,
    onSave: (Birthday?) -> Unit,
    onClose: () -> Unit,
    saving: Boolean = false,
    asksToDiscard: Boolean = true,
): DockPanel {
    val title = stringResource(ProfilePanel.Birthday.title)
    val start = birthday ?: Birthday(day = 1, month = 1)
    var chosen by remember(birthday) { mutableStateOf(start) }
    val remove = DockChoice(stringResource(Res.string.accounts_profile_mobile_birthday_delete)) { onSave(null) }
    return DockPanel(
        key = ProfilePanel.Birthday,
        title = title,
        onClose = onClose,
        hasUnsavedChanges = asksToDiscard && chosen != start,
        row = {
            DockButtonRow(
                text = save,
                onClick = { if (chosen == birthday) onClose() else onSave(chosen) },
                busy = saving,
                choices = listOfNotNull(remove.takeIf { birthday != null }),
            )
        },
    ) {
        PanelTitle(title)
        BirthdayWheels(
            day = chosen.day,
            month = chosen.month,
            year = chosen.year ?: NO_YEAR,
            currentYear = currentYear,
            onChange = { day, month, picked ->
                val year = picked.takeIf { it != NO_YEAR }
                chosen = Birthday(day.coerceAtMost(daysInMonth(month, year)), month, year)
            },
            enabled = !saving,
        )
        PanelHint(hint)
    }
}
