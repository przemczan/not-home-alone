import { DOCUMENTS_MODULE_KEY, documentsEvents } from "@nothomealone/contracts";
import type { ModuleDefinition, ModulePlatform } from "../../platform/modules/index.ts";
import { documentsRouteHandlers } from "./adapters/http/documents-handlers.ts";
import { LiveDocumentChanges } from "./adapters/live-updates/live-document-changes.ts";
import { SqliteDocumentRepository } from "./adapters/sqlite/sqlite-document-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { PlatformDocumentFiles } from "./adapters/storage/platform-document-files.ts";
import { PlatformMemberLocale } from "./adapters/translations/platform-member-locale.ts";
import { AddDocument } from "./application/add-document.ts";
import { DeleteDocument } from "./application/delete-document.ts";
import { GetDocument } from "./application/get-document.ts";
import { ListDocuments } from "./application/list-documents.ts";
import { ReadDocumentFile } from "./application/read-document-file.ts";
import { RemoveMemberFromDocuments } from "./application/remove-member.ts";
import { RenewDocument } from "./application/renew-document.ts";
import { SaveDocument } from "./application/save-document.ts";
import { SeenDocuments } from "./application/seen-documents.ts";
import { ShareDocument } from "./application/share-document.ts";
import type { Writing } from "./application/writing.ts";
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
  const writing: Writing = {
    seen,
    documents,
    members,
    files: new PlatformDocumentFiles(platform),
    transactions: new SqliteTransactionRunner(platform.database.sqlite),
    changes,
    clock: platform.clock,
  };
  const listDocuments = new ListDocuments({ seen, locale: new PlatformMemberLocale(platform) });

  return {
    key: DOCUMENTS_MODULE_KEY,
    nameKey: "name",
    // docs/documents/spec.md, Who may do what: a Parent starts with edit, a Child with view.
    roleDefaults: { parent: "edit", child: "view" },
    routes: documentsRouteHandlers(
      {
        listDocuments,
        getDocument: new GetDocument(seen),
        addDocument: new AddDocument(writing),
        saveDocument: new SaveDocument(writing),
        renewDocument: new RenewDocument(writing),
        shareDocument: new ShareDocument(writing),
        deleteDocument: new DeleteDocument(writing),
        readDocumentFile: new ReadDocumentFile(seen),
      },
      platform.files,
    ),
    eventTypes: documentsEvents,
    search: {
      key: DOCUMENTS_MODULE_KEY,
      find: ({ familyId, member, query }) =>
        listDocuments
          .execute({ familyId, ...member }, { query })
          .map(({ id, title }) => ({ title, path: `/documents/${id}` })),
    },
    // A removed member's private documents go with their files; those they shared stay under their
    // name (docs/documents/decisions/0008-removed-owner.md). Those rows keep pointing at the
    // member, so removal must keep the member's row (marked removed) rather than delete it.
    memberRemoved: ({ tx, familyId, memberId }) =>
      new RemoveMemberFromDocuments({
        documents: new SqliteDocumentRepository(tx),
        members,
        changes,
      }).execute(familyId, memberId),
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
