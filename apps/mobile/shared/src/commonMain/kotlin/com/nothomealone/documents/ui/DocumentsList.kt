package com.nothomealone.documents.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.documents.data.ExpiryGroup
import com.nothomealone.documents.data.groupByExpiry
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_list_empty_title
import com.nothomealone.resources.documents_list_empty_view
import com.nothomealone.resources.documents_list_empty_view_title
import com.nothomealone.resources.documents_list_groups_later
import com.nothomealone.resources.documents_list_groups_long_expired
import com.nothomealone.resources.documents_list_groups_none
import com.nothomealone.resources.documents_list_groups_soon
import com.nothomealone.resources.documents_list_load_failed
import com.nothomealone.resources.documents_list_load_failed_title
import com.nothomealone.resources.documents_list_nothing_in_title
import com.nothomealone.resources.documents_list_offline_title
import com.nothomealone.resources.documents_list_show_more
import com.nothomealone.resources.documents_mobile_list_empty
import com.nothomealone.resources.documents_mobile_list_nothing_in
import com.nothomealone.resources.documents_mobile_list_nothing_in_view
import com.nothomealone.resources.documents_mobile_list_offline
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_files
import com.nothomealone.resources.ic_wifi_off
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.SectionedList
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The screen's list by when the documents expire, or why there is none. */
@Composable
internal fun DocumentsBody(
    uiState: DocumentsUiState,
    actions: DocumentsScreenActions,
    padding: PaddingValues,
) {
    val today = uiState.viewer.today
    when {
        uiState.viewer.offline -> {
            ScreenMessage(
                icon = Res.drawable.ic_wifi_off,
                title = stringResource(Res.string.documents_list_offline_title),
                text = stringResource(Res.string.documents_mobile_list_offline),
                padding = padding,
            )
        }

        uiState.loaded is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_cloud_off,
                title = stringResource(Res.string.documents_list_load_failed_title),
                text = stringResource(Res.string.documents_list_load_failed),
                padding = padding,
            )
        }

        uiState.loaded == LoadState.Loading || today == null -> {
            ScreenLoading(padding)
        }

        uiState.shown.isEmpty() -> {
            NoDocuments(uiState, padding)
        }

        else -> {
            SectionedList(
                sections = expirySections(uiState.shown, today),
                keyOf = { it.id },
                padding = padding,
                modifier = Modifier.testTag("documents-list"),
            ) { document -> DocumentRow(document, uiState.viewer.people, today, onOpen = { actions.onOpen(document) }) }
        }
    }
}

/** What expires soon shows whole, as each of its rows waits for someone. */
@Composable
private fun expirySections(
    documents: List<DocumentSummary>,
    today: LocalDate,
): List<RowsSection<DocumentSummary>> =
    groupByExpiry(documents, today).map { (group, rows) ->
        RowsSection(
            key = "group-$group",
            title = stringResource(group.title),
            rows = rows,
            count = rows.size,
            foldsLong = group != ExpiryGroup.Soon,
            moreText =
                if (group == ExpiryGroup.LongExpired) {
                    ({ pluralStringResource(Res.plurals.documents_list_show_more, it, it) })
                } else {
                    null
                },
        )
    }

private val ExpiryGroup.title: StringResource
    get() =
        when (this) {
            ExpiryGroup.Soon -> Res.string.documents_list_groups_soon
            ExpiryGroup.Later -> Res.string.documents_list_groups_later
            ExpiryGroup.NoDate -> Res.string.documents_list_groups_none
            ExpiryGroup.LongExpired -> Res.string.documents_list_groups_long_expired
        }

/** None at all, or none in the category picked. */
@Composable
private fun NoDocuments(
    uiState: DocumentsUiState,
    padding: PaddingValues,
) {
    val mayAdd = uiState.viewer.mayAdd
    val category = uiState.category
    if (category != null && uiState.all.isNotEmpty()) {
        ScreenMessage(
            icon = category.icon,
            title = stringResource(Res.string.documents_list_nothing_in_title, stringResource(category.label)),
            text =
                stringResource(
                    if (mayAdd) Res.string.documents_mobile_list_nothing_in else Res.string.documents_mobile_list_nothing_in_view,
                ),
            padding = padding,
        )
        return
    }
    ScreenMessage(
        icon = Res.drawable.ic_files,
        title = stringResource(if (mayAdd) Res.string.documents_list_empty_title else Res.string.documents_list_empty_view_title),
        text = stringResource(if (mayAdd) Res.string.documents_mobile_list_empty else Res.string.documents_list_empty_view),
        padding = padding,
    )
}
