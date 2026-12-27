package com.nothomealone.justsayit

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.GetJustSayIt200Response
import com.nothomealone.api.models.GetJustSayIt200ResponseSentTo.Receiver
import com.nothomealone.api.models.SuggestFromSentence200ResponseSuggestionsInner
import com.nothomealone.api.models.SuggestFromSentence200ResponseSuggestionsInnerOneOf
import com.nothomealone.api.models.SuggestFromSentence200ResponseSuggestionsInnerOneOf1
import com.nothomealone.api.models.SuggestFromSentence200ResponseSuggestionsInnerOneOf2
import com.nothomealone.api.models.SuggestFromSentenceRequest
import com.nothomealone.api.models.SuggestFromSentenceRequestSentTo
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.ProblemTypes
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.isNotFound
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.modules.SuggestedPerson
import com.nothomealone.modules.Suggestion
import io.ktor.client.plugins.HttpTimeout
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlin.time.Duration.Companion.seconds
import com.nothomealone.api.models.SuggestFromSentenceRequestSentTo.Receiver as RequestReceiver

/** The contracts' `SENTENCE_MAX_LENGTH`. */
const val SENTENCE_MAX_LENGTH = 500

/** The server gives a model in the home network 60 s, as it may have to load; the phone waits a little longer than that. */
private val AnswerTimeout = 75.seconds

object JustSayItQueries {
    /** Whether the member may use "Just say it", and who reads what they say. */
    const val OFFER = "just-say-it"
}

/** Who reads a sentence. */
sealed interface SentenceReceiver {
    /** What it is called; null for a model in the family's own network. */
    val name: String?

    data object Claude : SentenceReceiver {
        override val name = "Claude"
    }

    data object OpenAi : SentenceReceiver {
        override val name = "OpenAI"
    }

    data object HomeNetwork : SentenceReceiver {
        override val name = null
    }

    /** Another service, known by its [host]. */
    data class Other(
        val host: String?,
    ) : SentenceReceiver {
        override val name = host
    }
}

/** "Just say it" as the member may use it now. */
data class JustSayItOffer(
    val sentTo: SentenceReceiver,
    /** Calls fail until an admin does something. */
    val needsAdmin: Boolean,
)

/** Why a sentence got no suggestions, by what the member can do about it. */
enum class SayingFailure {
    NotAnswering,

    /** The member may no longer use it. */
    Off,

    /** The sentence wasn't sent, as it would go to someone other than the member was told. */
    ProviderChanged,
    NeedsAdmin,
    NotUsable,
    TooManyTries,

    /** The provider answered, but found nothing to add. */
    NothingFound,
}

class SayingFailedException(
    val failure: SayingFailure,
    cause: Exception? = null,
) : Exception(failure.name, cause)

/** "Just say it" (docs/integrations/ai-provider.md#just-say-it): a sentence in, suggestions out. */
interface JustSayItRepository {
    /** Null while the member can't use it: the family has no AI provider, or the server is too old to know of it. */
    val offer: Flow<LoadState<JustSayItOffer?>>

    /** Loads [offer] again, as no live event tells that an admin changed the provider. */
    fun reloadOffer()

    /**
     * What [sentence] suggests adding, one or more, or a [SayingFailedException]. Nothing is added. It is sent only to
     * [sentTo], whom the member was told of. Cancelling it ends the call to the provider.
     */
    suspend fun suggestionsIn(
        sentence: String,
        sentTo: SentenceReceiver,
    ): List<Suggestion>
}

class ApiJustSayItRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : JustSayItRepository {
    override val offer: Flow<LoadState<JustSayItOffer?>> =
        queryCache.observe(JustSayItQueries.OFFER) {
            try {
                offerOf(signedInApi.api().getJustSayIt().body())
            } catch (exception: ApiProblemException) {
                if (exception.isNotFound()) null else throw exception
            }
        }

    override fun reloadOffer() = queryCache.invalidate(JustSayItQueries.OFFER)

    override suspend fun suggestionsIn(
        sentence: String,
        sentTo: SentenceReceiver,
    ): List<Suggestion> {
        val suggestions =
            try {
                patientApi()
                    .suggestFromSentence(SuggestFromSentenceRequest(sentence, sentTo.toApi()))
                    .body()
                    .suggestions
                    .map(::suggestionOf)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                throw failed(exception)
            }
        return suggestions.ifEmpty { throw SayingFailedException(SayingFailure.NothingFound) }
    }

    /** The API with time for the provider to answer: the phone's HTTP engine gives up after 10 s of silence. */
    private fun patientApi(): DefaultApi =
        signedInApi.api { origin, client ->
            DefaultApi(
                origin,
                client.config {
                    install(HttpTimeout) {
                        requestTimeoutMillis = AnswerTimeout.inWholeMilliseconds
                        socketTimeoutMillis = AnswerTimeout.inWholeMilliseconds
                    }
                },
            )
        }

    private suspend fun failed(exception: Exception): SayingFailedException {
        val type = (exception as? ApiProblemException)?.problem?.type
        // The offer said otherwise. It is loaded again first, so the failure shows beside who reads a sentence now.
        if (type == PROVIDER_OFF || type == PROVIDER_CHANGED || type == NEEDS_ADMIN) queryCache.refresh(JustSayItQueries.OFFER)
        val failure =
            when (type) {
                PROVIDER_OFF -> SayingFailure.Off
                PROVIDER_CHANGED -> SayingFailure.ProviderChanged
                NEEDS_ADMIN -> SayingFailure.NeedsAdmin
                NOT_USABLE -> SayingFailure.NotUsable
                ProblemTypes.RATE_LIMITED -> SayingFailure.TooManyTries
                else -> SayingFailure.NotAnswering
            }
        return SayingFailedException(failure, exception)
    }

    private companion object {
        const val PROVIDER_OFF = "/problems/ai-provider-off"
        const val PROVIDER_CHANGED = "/problems/ai-provider-changed"
        const val NEEDS_ADMIN = "/problems/ai-provider-needs-admin"
        const val NOT_USABLE = "/problems/ai-answer-not-usable"
    }
}

private fun offerOf(answer: GetJustSayIt200Response): JustSayItOffer? {
    val sentTo = answer.sentTo
    if (!answer.available || sentTo == null) return null
    val receiver =
        when (sentTo.receiver) {
            Receiver.claude -> SentenceReceiver.Claude
            Receiver.openai -> SentenceReceiver.OpenAi
            Receiver.homeMinusNetwork -> SentenceReceiver.HomeNetwork
            Receiver.other -> SentenceReceiver.Other(sentTo.host)
        }
    return JustSayItOffer(sentTo = receiver, needsAdmin = answer.needsAdmin)
}

private fun SentenceReceiver.toApi(): SuggestFromSentenceRequestSentTo =
    when (this) {
        SentenceReceiver.Claude -> SuggestFromSentenceRequestSentTo(RequestReceiver.claude, host = null)
        SentenceReceiver.OpenAi -> SuggestFromSentenceRequestSentTo(RequestReceiver.openai, host = null)
        SentenceReceiver.HomeNetwork -> SuggestFromSentenceRequestSentTo(RequestReceiver.homeMinusNetwork, host = null)
        is SentenceReceiver.Other -> SuggestFromSentenceRequestSentTo(RequestReceiver.other, host)
    }

private fun suggestionOf(answer: SuggestFromSentence200ResponseSuggestionsInner): Suggestion =
    when (val found = answer.actualInstance) {
        is SuggestFromSentence200ResponseSuggestionsInnerOneOf -> {
            Suggestion.Event(
                title = found.title,
                place = found.place,
                time = eventTimeOf(found),
                people = found.people.map { SuggestedPerson(it.name, it.memberId) },
            )
        }

        is SuggestFromSentence200ResponseSuggestionsInnerOneOf1 -> {
            Suggestion.ShoppingItem(name = found.name, quantity = found.quantity, unit = found.unit?.value)
        }

        is SuggestFromSentence200ResponseSuggestionsInnerOneOf2 -> {
            Suggestion.Task(
                title = found.title,
                dueDate = found.dueDate,
                dueTime = found.dueTime?.let(LocalTime::parse),
                person = found.person?.let { SuggestedPerson(it.name, it.memberId) },
            )
        }

        else -> {
            error("A suggestion of no known kind")
        }
    }

private fun eventTimeOf(event: SuggestFromSentence200ResponseSuggestionsInnerOneOf): Suggestion.EventTime =
    if (event.allDay) {
        Suggestion.EventTime.AllDay(LocalDate.parse(event.start), LocalDate.parse(event.end))
    } else {
        Suggestion.EventTime.Timed(LocalDateTime.parse(event.start), LocalDateTime.parse(event.end), event.timeZone)
    }
