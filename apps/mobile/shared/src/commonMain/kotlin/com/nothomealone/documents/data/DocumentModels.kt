package com.nothomealone.documents.data

import kotlinx.datetime.LocalDate
import kotlinx.serialization.Serializable
import kotlin.time.Instant

/** At most this many files in one document (docs/documents/decisions/0004). */
const val MAX_FILES_PER_DOCUMENT: Int = 10

/** At most this many reminder choices on one document (docs/documents/decisions/0006). */
const val MAX_REMINDER_CHOICES: Int = 5

/** The fixed categories (docs/documents/decisions/0003), in the order the member picks from; [key] is the server's. */
enum class DocumentCategory(
    val key: String,
) {
    Warranties("warranties"),
    Insurance("insurance"),
    Car("car"),
    Home("home"),
    Identity("identity"),
    Health("health"),
    Money("money"),
    Contracts("contracts"),
    SchoolAndWork("school-and-work"),
    Other("other"),
}

/** Who sees a document (docs/documents/decisions/0001); [key] is the server's. */
enum class DocumentSharing(
    val key: String,
) {
    Private("private"),
    Family("family"),
    Chosen("chosen"),
}

/** How long before its date a document reminds, the shortest first; [key] is the server's. */
enum class ReminderChoice(
    val key: String,
) {
    OnTheDay("on-the-day"),
    OneDay("1-day"),
    ThreeDays("3-days"),
    OneWeek("1-week"),
    TwoWeeks("2-weeks"),
    OneMonth("1-month"),
    TwoMonths("2-months"),
    ThreeMonths("3-months"),
    SixMonths("6-months"),
}

/** What the signed-in member may do with a document, as the server worked it out. */
data class DocumentActions(
    /** Edit and renew. */
    val edit: Boolean,
    val share: Boolean,
    val remind: Boolean,
    /** False once its owner was removed, as nobody is left to keep it for. */
    val makePrivate: Boolean,
    val delete: Boolean,
)

/** A document as its row in the list and on Today shows it. */
data class DocumentSummary(
    val id: String,
    val ownerId: String,
    val title: String,
    val category: DocumentCategory,
    val expiresOn: LocalDate?,
    val sharing: DocumentSharing,
    val chosenMemberIds: List<String>,
)

/** One document, whole. */
data class FamilyDocument(
    val summary: DocumentSummary,
    val version: Long,
    val updatedAt: Instant,
    /** Who last added, edited or renewed it; null when the server doesn't know. */
    val updatedBy: String?,
    val actions: DocumentActions,
    val note: String,
    val reminders: List<ReminderChoice>,
    /** The picked members; the owner, always reminded, isn't among them. */
    val remindedMemberIds: List<String>,
    val files: List<DocumentFile>,
    /** The earlier versions, newest first. */
    val history: List<EarlierVersion>,
)

/** A photo or a PDF of a document; its URLs are whole. */
@Serializable
data class DocumentFile(
    val id: String,
    val name: String,
    val mediaType: String,
    val size: Long,
    val url: String,
    /** A photo's copies; null for a PDF. */
    val thumbnailUrl: String?,
    val displayUrl: String?,
    val width: Int?,
    val height: Int?,
) {
    val isPhoto: Boolean get() = displayUrl != null
}

/** What a document was before a Renew: its date and its files. */
data class EarlierVersion(
    val id: String,
    val expiresOn: LocalDate?,
    val files: List<DocumentFile>,
    val renewedBy: String,
    val renewedAt: Instant,
)

/** What Today lists: at most five documents, of [total] in all. */
data class ExpiringSoon(
    val documents: List<DocumentSummary>,
    val total: Int,
)

/** A member with view or edit on Documents, whom an owner can choose. */
data class DocumentMember(
    val id: String,
    val displayName: String,
)

/** What a form sends: [fileIds] in their order, each a file the document has now or a finished upload. */
data class DocumentContent(
    val title: String,
    val category: DocumentCategory,
    val note: String,
    val expiresOn: LocalDate?,
    val fileIds: List<String>,
)
