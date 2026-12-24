# 0017: Documents joins the modules

NotHomeAlone gets a Documents module (Polish: Dokumenty) for the household's
papers. It adds to the list of modules in [0012](0012-later-modules.md), which
stays as it was.

- **Status:** agreed, 2026-12-22, with the user, in the Initiative [Home documents](/work/initiatives/d08ab46e-646c-42b9-8d34-d4f08ecc78e3).

## Context

Warranties, insurance, car inspections and passports have two things in
common: someone needs the paper when it isn't at hand, and most have a date
that is easy to miss. Neither the initial modules nor the later ones in
[0012](0012-later-modules.md) cover them. A note holds no files, a chat file
is lost among messages, and a calendar event holds no paper.

## Decision

**Now**

- Documents with a title, a category, photos or PDFs, a note and an optional
  expiry or renewal date.
- Private, shared with the family, or shared with chosen members.
- Renew, with the old date and files kept as history.
- Search, reminders before the date, and a Today card for what expires soon.
- On the web and in the Android app.

**Later**

- Sending a document to chat.
- Expiry dates on the calendar.
- Documents saved on the phone, to open with no connection.

How each works is in the [Documents spec](../../documents/spec.md).

## Reasons

- The papers stay on the family's own server, which fits what NotHomeAlone is
  for.
- The platform already has files, reminders, permissions and backups, so the
  module is mostly its own rules and screens.
- The later items each touch another module or need an offline copy; the
  first version is useful without them.

## Alternatives rejected

- **Files on notes, with a date:** notes are private or for the whole family,
  and have no expiry, Renew or reminders.
- **Part of Photos or Stock,** both later modules: neither is about a paper
  and its date.
