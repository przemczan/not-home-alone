package com.nothomealone.documents

import androidx.navigation.NavGraphBuilder
import com.nothomealone.auth.AuthRepository
import com.nothomealone.documents.data.ApiDocumentsRepository
import com.nothomealone.documents.data.DocumentsQueries
import com.nothomealone.documents.data.DocumentsRepository
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.documentsViewerOf
import com.nothomealone.documents.ui.DocumentsViewModel
import com.nothomealone.documents.ui.document.DocumentViewModel
import com.nothomealone.documents.ui.form.DocumentFormViewModel
import com.nothomealone.documents.ui.renew.RenewViewModel
import com.nothomealone.documents.ui.today.DocumentsTodaySection
import com.nothomealone.documents.ui.today.DocumentsTodayViewModel
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.TabPlace
import com.nothomealone.modules.TodaySection
import com.nothomealone.profile.ProfileRepository
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_name
import com.nothomealone.resources.ic_files
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.OfflineState
import com.nothomealone.time.familyTimeZone
import kotlinx.coroutines.flow.Flow
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.core.scope.Scope
import org.koin.dsl.bind
import org.koin.dsl.module

/** Documents' live event types (packages/contracts/src/documents/events.ts). */
object DocumentsEvents {
    const val DOCUMENT_CREATED = "documents.document-created"
    const val DOCUMENT_CHANGED = "documents.document-changed"
    const val DOCUMENT_SHOWN = "documents.document-shown"
    const val DOCUMENT_HIDDEN = "documents.document-hidden"
    const val DOCUMENT_DELETED = "documents.document-deleted"
}

/**
 * Documents in the shell: its tile of More, its screens, its part of Today, and what each live event loads again: the
 * list, Today and every document open, so one hidden from the member goes from the phone at once.
 */
object DocumentsModuleEntry : ModuleEntry {
    override val key: String = ModuleKeys.DOCUMENTS

    override val tab: ModuleTab = ModuleTab(Res.string.documents_name, Res.drawable.ic_files, TabPlace.More, order = 3)

    override val rootRoute: Any = DocumentsRoute

    override val todaySection: TodaySection = DocumentsTodaySection

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = documentsGraph(navigator)

    override val invalidations: Map<String, Set<String>> =
        listOf(
            DocumentsEvents.DOCUMENT_CREATED,
            DocumentsEvents.DOCUMENT_CHANGED,
            DocumentsEvents.DOCUMENT_SHOWN,
            DocumentsEvents.DOCUMENT_HIDDEN,
            DocumentsEvents.DOCUMENT_DELETED,
        ).associateWith { setOf(DocumentsQueries.LIST, DocumentsQueries.EXPIRING_SOON, DocumentsQueries.DOCUMENT) } +
            listOf(LiveProtocol.MODULE_SWITCHED, LiveProtocol.PERMISSIONS_CHANGED).associateWith { setOf(DocumentsQueries.ROOT) } +
            // Who joined can be picked, and who left no longer counts among those who see a document.
            mapOf(LiveProtocol.MEMBERS_CHANGED to setOf(DocumentsQueries.MEMBERS))

    override val liveEvents: Set<String> = invalidations.keys - LiveProtocol.platformEvents.toSet()

    /** `/documents/<id>`, a reminder's link, opens the document; `/documents` and a new document's page open the list. */
    override fun routeForLink(link: AppLink): Any? =
        link
            .segmentsAfter(webPath)
            .singleOrNull()
            ?.takeIf { it != NEW_DOCUMENT_PATH }
            ?.let { DocumentRoute(it) }

    private const val NEW_DOCUMENT_PATH = "new"
}

val documentsModule: Module =
    module {
        single { DocumentsModuleEntry } bind ModuleEntry::class
        single<DocumentsRepository> { ApiDocumentsRepository(get(), get()) }
        viewModel { DocumentsViewModel(get(), get(), documentsViewer()) }
        viewModel { DocumentsTodayViewModel(get(), documentsViewer()) }
        // One document, by its id.
        viewModel { params -> DocumentViewModel(params.get(), get(), get(), get(), documentsViewer()) }
        // The form by its request, and Renew by its document, each with the tray of its files.
        viewModel { params -> DocumentFormViewModel(params.get(), params.get(), get(), get(), get(), formViewer()) }
        viewModel { params -> RenewViewModel(params.get(), params.get(), get(), get(), get(), formViewer()) }
    }

private fun Scope.documentsViewer(): Flow<DocumentsViewer> = viewerWith(get<EnabledModules>().permissionOnceKnown(ModuleKeys.DOCUMENTS))

// What is typed shows at once, even in a form that opens again before the modules load.
private fun Scope.formViewer(): Flow<DocumentsViewer> = viewerWith(get<EnabledModules>().permissionOf(ModuleKeys.DOCUMENTS))

private fun Scope.viewerWith(permission: Flow<ModulePermission?>): Flow<DocumentsViewer> =
    documentsViewerOf(
        session = get<AuthRepository>().session,
        members = get<MembersRepository>().members,
        withAccess = get<DocumentsRepository>().members,
        permission = permission,
        profile = get<ProfileRepository>().profile,
        familyZone = familyTimeZone(),
        offline = get<OfflineState>().offline,
        clock = get(),
    )
