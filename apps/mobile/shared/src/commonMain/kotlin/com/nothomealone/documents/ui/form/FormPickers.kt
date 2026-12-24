package com.nothomealone.documents.ui.form

import androidx.compose.foundation.ScrollState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.ui.icon
import com.nothomealone.documents.ui.label
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_files_move_down
import com.nothomealone.resources.documents_files_move_up
import com.nothomealone.resources.documents_form_category
import com.nothomealone.resources.documents_form_from_today
import com.nothomealone.resources.documents_form_no_date
import com.nothomealone.resources.documents_form_years
import com.nothomealone.resources.documents_mobile_files_move
import com.nothomealone.resources.documents_mobile_form_set_category
import com.nothomealone.resources.documents_mobile_form_set_date
import com.nothomealone.resources.documents_mobile_renewal_pick_date
import com.nothomealone.resources.ic_arrow_down
import com.nothomealone.resources.ic_arrow_up
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.MonthOrYears
import com.nothomealone.ui.components.MonthRow
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.plus
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What a form's panel or Renew's opens in a panel over it, which Back returns from. */
internal sealed interface FormPicker {
    data object Category : FormPicker

    data object Date : FormPicker

    /** The way up and down the list for the file of this id, which its handle does too. */
    data class MoveFile(
        val fileId: String,
    ) : FormPicker

    /** Asks whether what was typed and picked may go before Renew opens instead. */
    data object LeaveForRenew : FormPicker
}

/** What stays of a form's panel while a picker is open over it, outside its content, which is another one then. */
@Stable
internal class FormPanelState {
    val scroll = ScrollState(0)
    var picker: FormPicker? by mutableStateOf(null)

    /** Whether "Add more files" was tapped, which shows where they can come from. */
    var addsFiles: Boolean by mutableStateOf(false)

    fun closePicker() {
        picker = null
    }
}

/** The years from today most documents last, which a tap picks. */
private val UsualYears = listOf(1, 2, 5, 10)

/** The fixed categories with a check at the one picked; the wide button sets it. */
@Composable
internal fun categoryPanel(
    category: DocumentCategory,
    onSet: (DocumentCategory) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    var picked by remember { mutableStateOf(category) }
    val title = stringResource(Res.string.documents_form_category)
    return DockPanel(
        key = "document-category",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.documents_mobile_form_set_category, stringResource(picked.label)),
                onClick = { onSet(picked) },
                modifier = Modifier.testTag("document-category-set"),
            )
        },
    ) {
        PanelTitle(title)
        DocumentCategory.entries.forEach { offered ->
            PickRow(
                text = stringResource(offered.label),
                picked = offered == picked,
                onPick = { picked = offered },
                icon = offered.icon,
            )
        }
    }
}

/**
 * Picks the day a document expires: a month to turn, and the usual years counted from [today]. With no [date] yet the
 * month [from] shows and nothing is picked. "No date" stands over the wide button where [onClear] is given.
 */
@Composable
internal fun expiryDatePanel(
    title: String,
    date: LocalDate?,
    from: LocalDate,
    today: LocalDate,
    onSet: (LocalDate) -> Unit,
    onClose: () -> Unit,
    onClear: (() -> Unit)? = null,
): DockPanel {
    var picked by remember { mutableStateOf(date) }
    var month by remember { mutableStateOf(monthOf(date ?: from)) }
    var pickingYear by remember { mutableStateOf(false) }
    return DockPanel(
        key = "document-date",
        title = title,
        onClose = { if (pickingYear) pickingYear = false else onClose() },
        row = {
            DockButtonRow(
                text =
                    picked?.let { stringResource(Res.string.documents_mobile_form_set_date, dateText(it).resolve()) }
                        ?: stringResource(Res.string.documents_mobile_renewal_pick_date),
                onClick = { picked?.let(onSet) },
                enabled = picked != null,
                choices = listOfNotNull(onClear?.let { DockChoice(stringResource(Res.string.documents_form_no_date), it) }),
                modifier = Modifier.testTag("document-date-set"),
            )
        },
    ) {
        PanelTitle(title)
        MonthRow(month, minDate = null, pickingYear, onPickYear = { pickingYear = it }, onMonthChange = { month = it })
        MonthOrYears(
            month = month,
            minDate = null,
            today = today,
            picked = setOfNotNull(picked),
            pickingYear = pickingYear,
            onPick = { picked = it },
            onPickYear = { year ->
                month = LocalDate(year, month.month, 1)
                pickingYear = false
            },
        )
        PanelLabel(stringResource(Res.string.documents_form_from_today))
        ChipGroup {
            UsualYears.forEach { years ->
                val offered = today.plus(years, DateTimeUnit.YEAR)
                ChoiceChip(
                    text = pluralStringResource(Res.plurals.documents_form_years, years, years),
                    selected = offered == picked,
                    onSelectedChange = {
                        picked = offered
                        month = monthOf(offered)
                        pickingYear = false
                    },
                    onlyOne = true,
                )
            }
        }
    }
}

private fun monthOf(date: LocalDate) = LocalDate(date.year, date.month, 1)

/** The way up and down the list for the file of [fileId], for whoever can't drag its handle; null once it is gone. */
@Composable
internal fun moveFilePanel(
    fileId: String,
    files: List<FormFile>,
    onMove: (to: Int) -> Unit,
    onClose: () -> Unit,
): DockPanel? {
    val index = files.indexOfFirst { it.id == fileId }
    val name = files.getOrNull(index)?.name ?: return null
    val title = stringResource(Res.string.documents_mobile_files_move, name)
    return DockPanel(key = "document-move-$fileId", title = title, onClose = onClose) {
        PanelTitle(title)
        if (index > 0) {
            OptionRow(
                text = stringResource(Res.string.documents_files_move_up, name),
                icon = Res.drawable.ic_arrow_up,
                onClick = { onMove(index - 1) },
            )
        }
        if (index < files.lastIndex) {
            OptionRow(
                text = stringResource(Res.string.documents_files_move_down, name),
                icon = Res.drawable.ic_arrow_down,
                onClick = { onMove(index + 1) },
            )
        }
    }
}
