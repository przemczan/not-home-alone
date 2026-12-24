import {
  documentsRoutes,
  problemTypes,
  type DocumentFile as DocumentFileBody,
  type DocumentSummary as DocumentSummaryBody,
  type FamilyDocument as DocumentBody,
} from "@nothomealone/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { sendStoredFile } from "../../../../platform/http/send-stored-file.ts";
import {
  moduleRoute,
  type FileStorage,
  type ModuleRoute,
} from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { AddDocument } from "../../application/add-document.ts";
import type { ChangeDocumentReminders } from "../../application/change-reminders.ts";
import type { DeleteDocument } from "../../application/delete-document.ts";
import type { GetDocument } from "../../application/get-document.ts";
import type { ListDocuments } from "../../application/list-documents.ts";
import type { ListDocumentMembers } from "../../application/list-document-members.ts";
import type { ListDocumentsExpiringSoon } from "../../application/list-expiring-soon.ts";
import type { FileCopy, ReadDocumentFile } from "../../application/read-document-file.ts";
import type { RenewDocument } from "../../application/renew-document.ts";
import type { SaveDocument } from "../../application/save-document.ts";
import type { SeenDocument, SeenListedDocument } from "../../application/seen-documents.ts";
import type { ShareDocument } from "../../application/share-document.ts";
import type { DocumentFile } from "../../domain/document.ts";
import { answeringProblems } from "./problems.ts";

export interface DocumentsServices {
  readonly listDocuments: ListDocuments;
  readonly listDocumentsExpiringSoon: ListDocumentsExpiringSoon;
  readonly listDocumentMembers: ListDocumentMembers;
  readonly getDocument: GetDocument;
  readonly addDocument: AddDocument;
  readonly saveDocument: SaveDocument;
  readonly renewDocument: RenewDocument;
  readonly shareDocument: ShareDocument;
  readonly changeDocumentReminders: ChangeDocumentReminders;
  readonly deleteDocument: DeleteDocument;
  readonly readDocumentFile: ReadDocumentFile;
}

type FileBytes = Pick<FileStorage, "getFile" | "openRead">;

/** The module's routes with their handlers. */
export function documentsRouteHandlers(
  services: DocumentsServices,
  fileBytes: FileBytes,
): ModuleRoute[] {
  return [...documentRoutes(services), ...fileRoutes(services, fileBytes)];
}

function documentRoutes(services: DocumentsServices): ModuleRoute[] {
  return [
    moduleRoute(documentsRoutes.listDocuments, async ({ query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          documents: services.listDocuments.execute(actorOf(context), query).map(summaryBody),
        },
      })),
    ),
    moduleRoute(documentsRoutes.listDocumentsExpiringSoon, async (_request, context) =>
      answeringProblems(() => {
        const { documents, total } = services.listDocumentsExpiringSoon.execute(actorOf(context));
        return { status: 200, body: { documents: documents.map(summaryBody), total } };
      }),
    ),
    moduleRoute(documentsRoutes.listDocumentMembers, async () =>
      answeringProblems(() => ({
        status: 200,
        body: { members: services.listDocumentMembers.execute() },
      })),
    ),
    moduleRoute(documentsRoutes.getDocument, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: documentBody(services.getDocument.execute(actorOf(context), params.documentId)),
      })),
    ),
    moduleRoute(documentsRoutes.addDocument, async ({ body }, context) =>
      answeringProblems(async () => ({
        status: 201,
        body: documentBody(await services.addDocument.execute(actorOf(context), body)),
      })),
    ),
    moduleRoute(documentsRoutes.saveDocument, async ({ params, body }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: documentBody(
          await services.saveDocument.execute(actorOf(context), params.documentId, body),
        ),
      })),
    ),
    moduleRoute(documentsRoutes.renewDocument, async ({ params, body }, context) =>
      answeringProblems(async () => ({
        status: 201,
        body: documentBody(
          await services.renewDocument.execute(actorOf(context), params.documentId, body),
        ),
      })),
    ),
    moduleRoute(documentsRoutes.shareDocument, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: documentBody(
          services.shareDocument.execute(actorOf(context), params.documentId, {
            kind: body.sharing,
            chosenMemberIds: body.chosenMemberIds,
          }),
        ),
      })),
    ),
    moduleRoute(documentsRoutes.changeDocumentReminders, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: documentBody(
          services.changeDocumentReminders.execute(actorOf(context), params.documentId, {
            choices: body.reminders,
            memberIds: body.remindedMemberIds,
          }),
        ),
      })),
    ),
    moduleRoute(documentsRoutes.deleteDocument, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteDocument.execute(actorOf(context), params.documentId);
        return { status: 204 };
      }),
    ),
  ];
}

function fileRoutes(services: DocumentsServices, fileBytes: FileBytes): ModuleRoute[] {
  // HEAD is answered by the same handlers, which send the headers without opening the bytes.
  const sendCopy = async (
    copy: FileCopy,
    fileId: string,
    context: RequestContext,
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply> => {
    const caller = actorOf(context);
    const copyId = await answeringProblems(() =>
      services.readDocumentFile.copyId(caller, fileId, copy),
    );
    return sendDocumentFile(fileBytes, caller.familyId, { id: copyId }, request, reply);
  };
  return [
    moduleRoute(documentsRoutes.downloadFile, async ({ params }, context, { request, reply }) => {
      const caller = actorOf(context);
      const file = await answeringProblems(() =>
        services.readDocumentFile.execute(caller, params.fileId),
      );
      return sendDocumentFile(fileBytes, caller.familyId, file, request, reply);
    }),
    moduleRoute(
      documentsRoutes.downloadFileThumbnail,
      async ({ params }, context, { request, reply }) =>
        sendCopy("thumbnail", params.fileId, context, request, reply),
    ),
    moduleRoute(
      documentsRoutes.downloadFileDisplay,
      async ({ params }, context, { request, reply }) =>
        sendCopy("display", params.fileId, context, request, reply),
    ),
  ];
}

/**
 * Sends one of the documents' stored files, which the caller was found to see. A photo or a PDF
 * may open in the browser, as its type is the one the server found out: a PDF's stored row still
 * has the type its uploader declared, so the document file's own stands in for it.
 */
async function sendDocumentFile(
  fileBytes: FileBytes,
  familyId: string,
  file: Pick<DocumentFile, "id"> & Partial<Pick<DocumentFile, "mediaType">>,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const stored = fileBytes.getFile(familyId, file.id);
  if (stored === undefined) throw new HttpProblem(404, problemTypes.notFound);
  return sendStoredFile(
    request,
    reply,
    { ...stored, mediaType: file.mediaType ?? stored.mediaType },
    async (range) => fileBytes.openRead(familyId, stored.id, range),
  );
}

/**
 * The signed-in member a module route answers. The module guard refuses a signed-out caller before
 * any handler runs; the check stays so a mistake there fails closed.
 */
function actorOf(context: RequestContext): Actor {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

function summaryBody(document: SeenListedDocument): DocumentSummaryBody {
  return {
    ...sharedFields(document, document.expiresOn),
    fileCount: document.fileCount,
    actions: document.actions,
  };
}

function documentBody({ document, history, actions }: SeenDocument): DocumentBody {
  const { current, note, reminders } = document;
  return {
    ...sharedFields(document, current.expiresOn),
    note,
    reminders: [...reminders.choices],
    remindedMemberIds: [...reminders.memberIds],
    files: current.files.map(fileBody),
    history: history.map(({ id, expiresOn, files, renewedBy, renewedAt }) => ({
      id,
      expiresOn,
      files: files.map(fileBody),
      renewedBy,
      renewedAt: renewedAt.toISOString(),
    })),
    actions,
  };
}

/** What the list and the document's own answer both tell. */
function sharedFields(
  document: Omit<SeenDocument["document"], "current" | "reminders">,
  expiresOn: string | null,
): Omit<DocumentSummaryBody, "fileCount" | "actions"> {
  const { id, ownerId, title, category, sharing, version } = document;
  const { createdAt, updatedAt, updatedBy } = document;
  return {
    id,
    ownerId,
    title,
    category,
    expiresOn,
    sharing: sharing.kind,
    chosenMemberIds: sharing.kind === "chosen" ? [...sharing.memberIds] : [],
    version,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    updatedBy,
  };
}

function fileBody(file: DocumentFile): DocumentFileBody {
  const { id, name, mediaType, size, addedBy, copies } = file;
  const pathOf = (route: { readonly path: string }): string =>
    route.path.replace(":fileId", encodeURIComponent(id));
  return {
    id,
    name,
    mediaType,
    size,
    addedBy,
    downloadUrl: pathOf(documentsRoutes.downloadFile),
    thumbnailUrl: copies === null ? null : pathOf(documentsRoutes.downloadFileThumbnail),
    displayUrl: copies === null ? null : pathOf(documentsRoutes.downloadFileDisplay),
    width: copies?.width ?? null,
    height: copies?.height ?? null,
  };
}
