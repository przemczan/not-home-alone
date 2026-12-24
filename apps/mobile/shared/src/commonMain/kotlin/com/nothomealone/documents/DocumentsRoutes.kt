package com.nothomealone.documents

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.documents.ui.DocumentsScreen
import com.nothomealone.documents.ui.document.DocumentScreen
import com.nothomealone.documents.ui.document.DocumentVersionScreen
import com.nothomealone.shell.ShellNavigator
import kotlinx.serialization.Serializable

/** The documents, Documents' root, opened from More. */
@Serializable
data object DocumentsRoute

/** One document; [added] just now, so its screen offers to share it. */
@Serializable
data class DocumentRoute(
    val documentId: String,
    val added: Boolean = false,
)

/** What a document was before a Renew. */
@Serializable
data class DocumentVersionRoute(
    val documentId: String,
    val versionId: String,
)

/** Adds the documents' screens to the shell's graph, their root among them. */
fun NavGraphBuilder.documentsGraph(navigator: ShellNavigator) {
    composable<DocumentsRoute> { DocumentsScreen(navigator = navigator) }
    composable<DocumentRoute> { entry ->
        val route = entry.toRoute<DocumentRoute>()
        DocumentScreen(documentId = route.documentId, added = route.added, navigator = navigator)
    }
    composable<DocumentVersionRoute> { entry ->
        val route = entry.toRoute<DocumentVersionRoute>()
        DocumentVersionScreen(documentId = route.documentId, versionId = route.versionId, navigator = navigator)
    }
}
