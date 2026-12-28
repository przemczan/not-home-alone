package com.nothomealone.documents.ui

import androidx.compose.runtime.Composable
import androidx.navigation.NavGraphBuilder
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.TestModules
import com.nothomealone.modules.TodaySection
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.modules.TodaySectionState
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.today.TodayContent
import com.nothomealone.today.TodayUiState
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime

/** The family's papers as the design has them, for Anna on 22 December 2026, and Today with Documents' part. */
internal object DocumentsStates {
    fun summary(
        title: String,
        category: DocumentCategory,
        expiresOn: LocalDate? = null,
        sharing: DocumentSharing = DocumentSharing.Family,
        owner: String = "m1",
        chosen: List<String> = emptyList(),
    ) = DocumentSummary(title, owner, title, category, expiresOn, sharing, chosen)

    private fun chosen(
        title: String,
        category: DocumentCategory,
        expiresOn: LocalDate?,
        owner: String,
        vararg members: String,
    ) = summary(title, category, expiresOn, DocumentSharing.Chosen, owner, members.toList())

    val expiringSoon =
        listOf(
            summary("Home insurance", DocumentCategory.Insurance, LocalDate(2026, 12, 18)),
            summary("Car inspection", DocumentCategory.Car, LocalDate(2027, 1, 3)),
            summary("My passport", DocumentCategory.Identity, LocalDate(2027, 1, 19), DocumentSharing.Private),
        )

    private val longExpired =
        listOf(
            summary("Travel insurance, Croatia", DocumentCategory.Insurance, LocalDate(2026, 8, 31)),
            summary("Phone warranty", DocumentCategory.Warranties, LocalDate(2026, 5, 2), DocumentSharing.Private),
        )

    val family =
        expiringSoon +
            listOf(
                chosen("Internet contract", DocumentCategory.Contracts, LocalDate(2027, 3, 14), "m2", "m1"),
                summary("Boiler service", DocumentCategory.Home, LocalDate(2027, 4, 30), owner = "m2"),
                summary("Washing machine warranty", DocumentCategory.Warranties, LocalDate(2027, 6, 8)),
                chosen("Ola’s passport", DocumentCategory.Identity, LocalDate(2028, 9, 2), "m1", "m2", "m4"),
                chosen("Birth certificates", DocumentCategory.Identity, null, "m1", "m2", "m3", "m4"),
                summary("Jan’s vaccinations", DocumentCategory.Health),
            ) + longExpired

    val manySoon = expiringSoon + (1..5).map { summary("Contract $it", DocumentCategory.Contracts, LocalDate(2027, 1, 19 + it % 3)) }

    /** 8 that expire soon, 31 later, 14 without a date and 9 expired long ago, one with a name too long for its row. */
    val many =
        manySoon +
            summary(
                "Washing machine warranty, with the receipt and the serial number",
                DocumentCategory.Warranties,
                LocalDate(2027, 6, 8),
            ) +
            (1..30).map { summary("Warranty $it", DocumentCategory.Warranties, LocalDate(2028, 1, it)) } +
            (1..14).map { summary("Certificate $it", DocumentCategory.SchoolAndWork) } +
            (1..7).map { summary("Old insurance $it", DocumentCategory.Insurance, LocalDate(2025, 2, it)) } +
            longExpired
}

/** Today with Documents' [section], and "To do" beside it unless [alone]. */
@Composable
internal fun DocumentsOnToday(
    alone: Boolean = false,
    section: @Composable () -> TodaySectionContent,
) {
    val toDo: @Composable () -> TodaySectionContent = {
        TodaySectionContent(TodaySectionState.Shown, rows = {
            SectionTitle("To do")
            ScreenRow(title = "Take the bins out", supporting = "18:00")
        })
    }
    TodayContent(
        uiState =
            TodayUiState(
                memberName = "Anna",
                now = LocalDateTime(2026, 12, 22, 9, 30),
                enabled = listOfNotNull(SectionModule("documents", 1, section), SectionModule("tasks", 2, toDo).takeIf { !alone }),
                modules = TodaySectionState.Shown,
            ),
        navigator = NoNavigation,
    )
}

private class SectionModule(
    override val key: String,
    order: Int,
    section: @Composable () -> TodaySectionContent,
) : ModuleEntry {
    override val tab: ModuleTab = TestModules.tasks.tab
    override val rootRoute: Any = key
    override val todaySection: TodaySection =
        object : TodaySection {
            override val order: Int = order

            @Composable
            override fun content(
                navigator: ShellNavigator,
                snackbar: SnackbarHostState,
            ): TodaySectionContent = section()
        }

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit
}
