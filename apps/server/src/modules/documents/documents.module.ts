import { DOCUMENTS_MODULE_KEY, documentsEvents, documentsRoutes } from "@nothomealone/contracts";
import type { ModuleDefinition, ModulePlatform } from "../../platform/modules/index.ts";
import { documentAssistantActions } from "./adapters/assistant/document-actions.ts";
import { documentsRouteHandlers } from "./adapters/http/documents-handlers.ts";
import { LiveDocumentChanges } from "./adapters/live-updates/live-document-changes.ts";
import {
  DOCUMENT_EXPIRES,
  PlatformReminderSchedule,
} from "./adapters/notifications/platform-reminder-schedule.ts";
import { SqliteDocumentRepository } from "./adapters/sqlite/sqlite-document-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { PlatformDocumentFiles } from "./adapters/storage/platform-document-files.ts";
import { PlatformMemberTime } from "./adapters/time/platform-member-time.ts";
import { PlatformMemberLocale } from "./adapters/translations/platform-member-locale.ts";
import { AddDocument } from "./application/add-document.ts";
import { ChangeDocumentReminders } from "./application/change-reminders.ts";
import { DeleteDocument } from "./application/delete-document.ts";
import { writerOf } from "./application/document-writer.ts";
import { GetDocument } from "./application/get-document.ts";
import { ListDocuments } from "./application/list-documents.ts";
import { ListDocumentMembers } from "./application/list-document-members.ts";
import { ListDocumentsExpiringSoon } from "./application/list-expiring-soon.ts";
import { ReadDocumentFile } from "./application/read-document-file.ts";
import { RemindersInStep } from "./application/reminders-in-step.ts";
import { RemoveMemberFromDocuments } from "./application/remove-member.ts";
import { RenewDocument } from "./application/renew-document.ts";
import { SaveDocument } from "./application/save-document.ts";
import { SeenDocuments } from "./application/seen-documents.ts";
import { ShareDocument } from "./application/share-document.ts";
import type { Writing } from "./application/writing.ts";
import { documentPath } from "./domain/document-path.ts";
import type { DocumentRepository } from "./ports/document-repository.ts";
import type { Members } from "./ports/members.ts";

/**
 * The composition root of Documents: the household's papers with their files, each private until
 * its owner shares it, and renewed with its history kept (docs/documents/spec.md).
 */
export function createDocumentsModule(platform: ModulePlatform): ModuleDefinition {
  const documents = new SqliteDocumentRepository(platform.database.db);
  const changes = new LiveDocumentChanges(platform.liveEvents);
  const members: Members = {
    has: (memberId) => platform.members.find(memberId) !== undefined,
    ids: () => platform.members.list().map((member) => member.memberId),
    list: () =>
      platform.members.list().map(({ memberId, displayName }) => ({ memberId, displayName })),
    permissionOf: (member) => platform.members.permissionFor(member, DOCUMENTS_MODULE_KEY),
    permissionOfMember: (memberId) => {
      const member = platform.members.find(memberId);
      if (member === undefined) return "none";
      const { role } = member;
      // Being an admin gives no permission on a module, so it needn't be known here.
      return platform.members.permissionFor(
        { memberId, role, isAdmin: false },
        DOCUMENTS_MODULE_KEY,
      );
    },
  };
  const seen = new SeenDocuments({ documents, members });
  const time = new PlatformMemberTime(platform);
  const locale = new PlatformMemberLocale(platform);
  const schedule = new PlatformReminderSchedule(platform);
  const remindersOf = (repository: DocumentRepository): RemindersInStep =>
    new RemindersInStep({
      documents: repository,
      schedule,
      members,
      time,
      clock: platform.clock,
    });
  const writing: Writing = {
    seen,
    documents,
    members,
    files: new PlatformDocumentFiles(platform),
    transactions: new SqliteTransactionRunner(platform.database.sqlite),
    changes,
    reminders: remindersOf(documents),
    clock: platform.clock,
  };
  const getDocument = new GetDocument(seen);
  const listDocuments = new ListDocuments({ seen, locale, time });

  return {
    key: DOCUMENTS_MODULE_KEY,
    nameKey: "name",
    // docs/documents/spec.md, Who may do what: a Parent starts with edit, a Child with view.
    roleDefaults: { parent: "edit", child: "view" },
    routes: documentsRouteHandlers(
      {
        listDocuments,
        listDocumentsExpiringSoon: new ListDocumentsExpiringSoon({ seen, locale, time }),
        listDocumentMembers: new ListDocumentMembers(members),
        getDocument,
        addDocument: new AddDocument(writing),
        saveDocument: new SaveDocument(writing),
        renewDocument: new RenewDocument(writing),
        shareDocument: new ShareDocument(writing),
        changeDocumentReminders: new ChangeDocumentReminders(writing),
        deleteDocument: new DeleteDocument(writing),
        readDocumentFile: new ReadDocumentFile(seen),
      },
      platform.files,
    ),
    eventTypes: documentsEvents,
    notificationTypes: [
      {
        name: DOCUMENT_EXPIRES,
        // The title has a variant for each reminder choice, which the reminder's `context` picks.
        titleKey: "notifications.documentExpires.title",
        bodyKey: "notifications.documentExpires.body",
        settingsLabelKey: "notifications.documentExpires.settingsLabel",
        audience: "members",
        itemVisibleTo: (documentId, member) => seen.isSeenBy(member, documentId),
      },
    ],
    // docs/documents/spec.md, Today card.
    todayCards: [{ key: "expires-soon", reads: [documentsRoutes.listDocumentsExpiringSoon] }],
    search: {
      find: ({ familyId, member, query, limit }) =>
        listDocuments
          .execute({ familyId, ...member }, { query })
          .slice(0, limit)
          .map(({ id, title, ownerId, updatedBy }) => ({
            kind: "document",
            itemId: id,
            title,
            path: documentPath(id),
            text: "",
            writer: writerOf({ ownerId, updatedBy }, member.memberId),
          })),
    },
    assistant: documentAssistantActions({ getDocument }),
    // A removed member's private documents go with their files; those they shared stay under their
    // name (docs/documents/decisions/0008-removed-owner.md). Those rows keep pointing at the
    // member, so removal must keep the member's row (marked removed) rather than delete it.
    memberRemoved: ({ tx, familyId, memberId }) => {
      const repository = new SqliteDocumentRepository(tx);
      return new RemoveMemberFromDocuments({
        documents: repository,
        members,
        changes,
        reminders: remindersOf(repository),
      }).execute(familyId, memberId);
    },
    // The module declares no `nextReminders`, as all of a document's reminders are stored at once.
    memberTimeZonesChanged: ({ tx, familyId, memberIds }) => {
      remindersOf(new SqliteDocumentRepository(tx)).followMembersTime(familyId, memberIds);
    },
    deleteData: ({ tx, familyId }) => ({
      filesToRemove: new SqliteDocumentRepository(tx).deleteAll(familyId),
    }),
    // Its files and their copies download only through its own routes, to those who see the document.
    files: {
      owns: ({ tx, familyId }, fileId) =>
        new SqliteDocumentRepository(tx).holdsFile(familyId, fileId),
      storageUse: ({ tx, familyId }) => new SqliteDocumentRepository(tx).storageUse(familyId),
    },
  };
}
