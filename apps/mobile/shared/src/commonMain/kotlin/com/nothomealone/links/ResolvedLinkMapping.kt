package com.nothomealone.links

import com.nothomealone.api.models.CreateCalendarEventRequestPlaceLink
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLink
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLinkOneOf
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLinkOneOf1
import com.nothomealone.api.models.ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLinkOneOf2

/*
 * Every route's link is the same generated one-of, whichever route the generator named it after: a chat message's
 * link and a calendar event's place link alike.
 */

/**
 * The link as the member sees it now. The spec makes its module required; the generator reads it as nullable, and
 * one missing shows as an unknown module.
 */
internal fun ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLink.toResolvedLink(): ResolvedLink =
    when (val link = actualInstance) {
        is ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLinkOneOf -> {
            ResolvedLink.available(link.module.orEmpty(), link.itemId, link.title, link.path)
        }

        is ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLinkOneOf1 -> {
            ResolvedLink.SwitchedOff(link.module.orEmpty())
        }

        is ListCalendarOccurrences200ResponseOccurrencesInnerOneOfPlaceLinkOneOf2 -> {
            ResolvedLink.NotAvailable(link.module.orEmpty())
        }

        // A state this app doesn't know yet is never opened.
        else -> {
            ResolvedLink.NotAvailable("")
        }
    }

/** The link as a request stores it. */
internal fun StoredLink.toApiStoredLink(): CreateCalendarEventRequestPlaceLink = CreateCalendarEventRequestPlaceLink(module, itemId)
