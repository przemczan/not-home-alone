# Product spec

NotHomeAlone is a self-hosted family hub, a clone of familyhub.pl, that a
family runs on its own server. This page holds only what is known so far; the
open questions are in the [README](README.md#open-questions).

## Vision

- A family shares its everyday life in one place: what to buy, what to
  remember, what to do, when things happen, and talking about it.
- It runs on the family's own server, installed with one script, so the data
  stays with them.
- The model is [familyhub.pl](https://familyhub.pl). NotHomeAlone aims to be a
  clone of it; how close is still open.

## Features

The initial features, each a [module](../modules/spec.md):

| Module | In short | Domain |
|---|---|---|
| Shopping list | Items to buy, shared and updated live | [shopping-list](../shopping-list/spec.md) |
| Notes | Notes members write and share | [notes](../notes/spec.md) |
| Chat | Messages between members, with file and image sharing | [chat](../chat/spec.md) |
| Tasks | Things to do, for members | [tasks](../tasks/spec.md) |
| Events | A calendar of what happens when | [events](../events/spec.md) |

Across every module:

- Many members on one instance, with roles and permissions
  ([accounts-and-access](../accounts-and-access/spec.md)).
- The same sign-in providers and account options as not-unreachable
  ([accounts-and-access](../accounts-and-access/spec.md)).
- Each module can be switched on or off for the whole instance
  ([modules](../modules/spec.md)).
- Changes show up live on every open screen
  ([live-updates](../live-updates/spec.md)).

## Platforms

- First: a web app in the browser.
- Later: a native mobile app. It is out of scope now, but nothing in the
  design may block it ([architecture](../architecture/spec.md)).

## Out of scope for now

- Writing app code, until the spec and design are agreed.
- The native mobile app itself.

## Glossary

A seed, in the product's own words. Each term grows its full definition in its
domain's spec; this list links there.

| Term | Meaning |
|---|---|
| [**Instance**](../installation/spec.md) | One installation of NotHomeAlone on one server. |
| [**Member**](../accounts-and-access/spec.md) | A person with an account on the instance (the term is still open). |
| [**Role**](../accounts-and-access/spec.md) | A named set of permissions a member holds. |
| [**Permission**](../accounts-and-access/spec.md) | What a member may see or do. |
| [**Module**](../modules/spec.md) | A feature that can be switched on or off for the whole instance. |
| [**Shopping list**](../shopping-list/spec.md) | The module for things to buy. |
| [**Note**](../notes/spec.md) | A piece of text a member writes in the notes module. |
| [**Chat**](../chat/spec.md) | The module for messages between members. |
| [**Task**](../tasks/spec.md) | A thing to do, in the tasks module. |
| [**Event**](../events/spec.md) | Something on the calendar, in the events module. |
| [**Live update**](../live-updates/spec.md) | A change that reaches every open screen without a reload. |
