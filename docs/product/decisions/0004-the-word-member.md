# 0004: A person on the instance is a "member" ("osoba" in Polish)

The word for a person with an account on the instance is **member**, in the
docs, the API and the code; the Polish UI says **osoba**.

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

The glossary used "member" with the term marked as still open
([spec](../spec.md#glossary)). familyhub.pl says "member" ("Invite member",
"Remove member") ([overview](../research/familyhub-overview.md#the-family-and-account-model)).
In Polish, "członek" alone reads badly and "członek rodziny" is long on a phone.

## Decision

- **Member** is the term in English: the UI, the docs, the API and the code
  all use it. A member belongs to the instance's family
  ([0001](0001-one-family-per-instance.md)).
- The Polish UI translates it as **osoba** (plural "osoby").

## Reasons

- A person is a member of the family the instance serves, and "member" is
  familyhub.pl's own word.
- "User" is a technical word the family never says.
- "Osoba" is short, neutral, and fits flatmates as well as a family
  ([0002](0002-audience.md)).

## Alternatives rejected

- **User:** technical, and cold in a family app.
- **Family member:** long, and wrong for flatmates.
- **Person:** too general to name an account in the API and the code.
- **Polish "domownik":** suggests someone who lives in the home, which a
  grandparent elsewhere does not.
- **Polish "członek rodziny":** long, and wrong for flatmates.
