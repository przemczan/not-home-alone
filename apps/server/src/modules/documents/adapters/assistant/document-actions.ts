import type { ModuleAssistantActions } from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import { writerOf } from "../../application/document-writer.ts";
import type { GetDocument } from "../../application/get-document.ts";
import type { SeenDocument } from "../../application/seen-documents.ts";
import { documentPath } from "../../domain/document-path.ts";
import { DocumentNotFound } from "../../domain/errors.ts";

export interface DocumentAssistantServices {
  readonly getDocument: GetDocument;
}

/**
 * What assistants may do with documents: read their details, never their files, whose names stay
 * out too (docs/integrations/assistants.md#actions).
 */
export function documentAssistantActions(
  services: DocumentAssistantServices,
): ModuleAssistantActions {
  return {
    actions: [],
    readers: {
      document: (context, documentId) => {
        const { familyId, member } = context;
        const seen = seenDocument(services.getDocument, { familyId, ...member }, documentId);
        if (seen === undefined) return undefined;
        const { document, history } = seen;
        const { id, title, category, ownerId, sharing, reminders, current, note } = document;
        return {
          fields: {
            id,
            title,
            category,
            owner: ownerId,
            expiresOn: current.expiresOn,
            sharing: sharing.kind,
            ...(sharing.kind === "chosen" ? { sharedWith: sharing.memberIds } : {}),
            reminders: reminders.choices,
            ...(reminders.memberIds.length === 0 ? {} : { alsoReminds: reminders.memberIds }),
            fileCount: current.files.length,
            timesRenewed: history.length,
            addedAt: document.createdAt.toISOString(),
            changedAt: document.updatedAt.toISOString(),
            ...(document.updatedBy === null ? {} : { changedBy: document.updatedBy }),
            link: context.link(documentPath(id)),
            ...context.writtenBy(writerOf(document, member.memberId)),
          },
          ...(note === "" ? {} : { text: note }),
        };
      },
    },
  };
}

function seenDocument(
  getDocument: GetDocument,
  actor: Actor,
  documentId: string,
): SeenDocument | undefined {
  try {
    return getDocument.execute(actor, documentId);
  } catch (error) {
    if (error instanceof DocumentNotFound) return undefined;
    throw error;
  }
}
