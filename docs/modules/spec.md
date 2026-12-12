# Modules spec

Every feature of NotHomeAlone is a module that can be switched on or off for
the whole instance. This page holds only what is known so far; the open
questions are in the [README](README.md#open-questions).

## What is known

- Each feature is a module: [shopping list](../shopping-list/spec.md),
  [notes](../notes/spec.md), [chat](../chat/spec.md),
  [tasks](../tasks/spec.md) and [calendar](../events/spec.md).
- A module is switched on or off globally, for the whole instance, not per
  member.
- More modules are expected later, so the module contract must let a new one
  be added without changing the others.
- The code architecture starts from the-office's, where modules are bounded
  contexts ([architecture](../architecture/spec.md)).
