# 0007: "Expires soon" is the last month; an expired document stays on Today for a month

The Today card shows documents from a month before their date to a month after
it. After that an expired document is only in the list.

- **Status:** settled, 2026-12-24, in [Documents: spec, decisions and build plan](/tasks/346abb24-3ffa-4d9b-bfd2-5b4dd11322b2), which asked for it to be settled in the spec. Not yet confirmed by the user.

## Context

The outcome asks for a card on Today with what expires soon
([Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3)).
It left open how soon, and what happens after the date.

## Decision

- **Expires soon:** from 1 month before the date to the date itself, counted
  as the 1 month reminder is, whatever reminders the document has.
- **Expired:** from the day after the date, marked so everywhere it shows.
- **On Today:** both of these, up to a month after the date; at most 5, then
  "N more".
- **In the list:** documents expired for over a month come last.
- The day is the member's own, else the family's, as for reminders.

## Reasons

- The card and the first reminder start on the same day, so they agree.
- What just expired is the most urgent of all; dropping it on the day would
  hide it exactly when it matters.
- An old warranty is never renewed. Without an end it would stay on Today for
  good, and sit at the top of the list.

## Alternatives rejected

- **Two weeks:** too late to book an inspection or compare insurance.
- **Following each document's first reminder:** a passport with a 6 month
  reminder would sit on Today for half a year.
- **Expired ones stay until dealt with:** the card fills with old warranties.
