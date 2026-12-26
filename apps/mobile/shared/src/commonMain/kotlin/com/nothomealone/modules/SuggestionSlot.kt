package com.nothomealone.modules

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import com.nothomealone.ui.components.DockPanel
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/** One thing "Just say it" found in a sentence (docs/integrations/ai-provider.md#just-say-it). Nothing was added yet. */
sealed interface Suggestion {
    data class Event(
        val title: String,
        /** Empty for none. */
        val place: String,
        val time: EventTime,
        val people: List<SuggestedPerson>,
    ) : Suggestion

    data class ShoppingItem(
        val name: String,
        /** Null when the sentence doesn't say. */
        val quantity: Double?,
        /** The server's key of the unit, such as `kg`; null for none. */
        val unit: String?,
    ) : Suggestion

    /** Its due day and time are on the family's clock. */
    data class Task(
        val title: String,
        val dueDate: LocalDate?,
        val dueTime: LocalTime?,
        /** Null for anyone. */
        val person: SuggestedPerson?,
    ) : Suggestion

    sealed interface EventTime {
        data class AllDay(
            val firstDay: LocalDate,
            val lastDay: LocalDate,
        ) : EventTime

        data class Timed(
            val start: LocalDateTime,
            val end: LocalDateTime,
            /** The member's own zone, which both are in; null leaves it to the family's. */
            val timeZone: String?,
        ) : EventTime
    }
}

/** Someone a sentence names. */
data class SuggestedPerson(
    /** As the sentence says it. */
    val name: String,
    /** Null when no member, or more than one, has that name: the member picks who it is. */
    val memberId: String?,
)

/**
 * The module's part of "Just say it": its own kind of [Suggestion], to show, change and add. Today never names the
 * module that takes one. Each module binds its own in Koin, `single { … } bind SuggestionSlot::class`. It needs no check
 * of the member's permission, as the server suggests only what they may add.
 */
fun interface SuggestionSlot {
    /** [suggestion] for the member to check; null for a kind that is another module's. */
    fun suggestedOf(suggestion: Suggestion): SuggestedThing?
}

/** The slots of every module, looked up once they are first needed. */
class SuggestionSlots(
    registered: () -> List<SuggestionSlot>,
) {
    val all: List<SuggestionSlot> by lazy(registered)
}

/** A suggestion in its module's hands until it is added or left out. It holds what the member changed, as snapshot state. */
@Stable
interface SuggestedThing {
    /** What it is, over its title: "Shopping item". */
    val kind: StringResource
    val icon: DrawableResource

    /** Its title as it stands, as the snackbar names it once added. */
    val title: String

    /** How its row reads now. */
    @Composable
    fun look(): SuggestedLook

    /** The panel that changes it, or, with [choosing], the one that makes the choice [SuggestedLook.choice] asks for. */
    @Composable
    fun panel(
        choosing: Boolean,
        onClose: () -> Unit,
    ): DockPanel

    /**
     * Adds it with the member's own permissions. False when it wasn't added, and [look] then says why until the member
     * changes it or tries again. It throws only when cancelled.
     */
    suspend fun add(): Boolean
}

/** What a [SuggestedThing]'s row says under its title. */
class SuggestedLook(
    /** Such as "Monday 28 December, 17:00–18:00"; null for nothing more. */
    val supporting: String?,
    /** What must be chosen before it can be added; null when nothing. */
    val choice: SuggestedChoice? = null,
    /** Why it wasn't added; null while it wasn't tried. */
    val failure: String? = null,
)

/** What the member must choose first, such as who "Kasia" is. */
class SuggestedChoice(
    /** The question on the row; null where the look's failure already asks. */
    val question: String?,
    /** The dock's wide button that opens the choice: "Choose who it's for". */
    val action: String,
    val icon: DrawableResource,
)
