import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
  sum,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Db } from "../../../../platform/database/open.ts";
import { files as storedFiles } from "../../../../platform/database/schema.ts";
import type {
  Document,
  DocumentFile,
  DocumentPeriod,
  DocumentSharing,
  EarlierPeriod,
} from "../../domain/document.ts";
import { REMINDER_CHOICES, type DocumentReminders } from "../../domain/reminders.ts";
import type {
  AddedFilesUse,
  DocumentRepository,
  FileOfDocument,
  ListedDocument,
} from "../../ports/document-repository.ts";
import {
  documentFiles,
  documentPeriods,
  documentRemindedMembers,
  documentReminders,
  documents,
  documentViewers,
} from "./schema.ts";

type DocumentRow = typeof documents.$inferSelect;
type FileRow = typeof documentFiles.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteDocumentRepository implements DocumentRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(familyId: string): ListedDocument[] {
    const viewers = this.#viewersByDocument(eq(documentViewers.familyId, familyId));
    const remindersOf = this.#reminders(familyId);
    return this.#db
      .select({
        document: getTableColumns(documents),
        expiresOn: documentPeriods.expiresOn,
        fileCount: count(documentFiles.fileId),
      })
      .from(documents)
      .innerJoin(documentPeriods, isCurrentPeriodOf(documents.id))
      .leftJoin(documentFiles, eq(documentFiles.periodId, documentPeriods.id))
      .where(eq(documents.familyId, familyId))
      .groupBy(documents.id)
      .all()
      .map(({ document, expiresOn, fileCount }) => ({
        ...detailsOf(document, viewers.get(document.id) ?? []),
        reminders: remindersOf(document.id),
        expiresOn,
        fileCount,
      }));
  }

  find(familyId: string, documentId: string): Document | undefined {
    const row = this.#db
      .select({ document: getTableColumns(documents), period: getTableColumns(documentPeriods) })
      .from(documents)
      .innerJoin(documentPeriods, isCurrentPeriodOf(documents.id))
      .where(and(eq(documents.familyId, familyId), eq(documents.id, documentId)))
      .get();
    if (row === undefined) return undefined;
    const filesOf = this.#filesByPeriod(familyId, [row.period.id]);
    return {
      ...detailsOf(row.document, this.#viewersOf(familyId, documentId)),
      reminders: this.#reminders(familyId, documentId)(documentId),
      current: {
        id: row.period.id,
        expiresOn: row.period.expiresOn,
        files: filesOf.get(row.period.id) ?? [],
      },
    };
  }

  findForMember(memberId: string, documentId: string): Document | undefined {
    const row = this.#db.get<{ familyId: string } | undefined>(
      sql`SELECT family_id AS familyId FROM members WHERE id = ${memberId}`,
    );
    return row === undefined ? undefined : this.find(row.familyId, documentId);
  }

  history(familyId: string, documentId: string): EarlierPeriod[] {
    const periods = this.#db
      .select()
      .from(documentPeriods)
      .where(
        and(
          eq(documentPeriods.familyId, familyId),
          eq(documentPeriods.documentId, documentId),
          isNotNull(documentPeriods.renewedAt),
        ),
      )
      .orderBy(desc(documentPeriods.number))
      .all();
    const filesOf = this.#filesByPeriod(
      familyId,
      periods.map((period) => period.id),
    );
    return periods.flatMap(({ id, expiresOn, renewedBy, renewedAt }) =>
      renewedBy === null || renewedAt === null
        ? []
        : [{ id, expiresOn, files: filesOf.get(id) ?? [], renewedBy, renewedAt }],
    );
  }

  findFile(familyId: string, fileId: string): FileOfDocument | undefined {
    const row = this.#db
      .select({ file: getTableColumns(documentFiles), document: getTableColumns(documents) })
      .from(documentFiles)
      .innerJoin(documentPeriods, eq(documentPeriods.id, documentFiles.periodId))
      .innerJoin(documents, eq(documents.id, documentPeriods.documentId))
      .where(and(eq(documentFiles.familyId, familyId), eq(documentFiles.fileId, fileId)))
      .get();
    if (row === undefined) return undefined;
    return {
      file: fileOf(row.file),
      document: detailsOf(row.document, this.#viewersOf(familyId, row.document.id)),
    };
  }

  add(document: Document): void {
    const {
      id,
      familyId,
      ownerId,
      title,
      category,
      note,
      version,
      createdAt,
      updatedAt,
      updatedBy,
    } = document;
    this.#db
      .insert(documents)
      .values({
        id,
        familyId,
        ownerId,
        title,
        category,
        note,
        sharing: document.sharing.kind,
        version,
        createdAt,
        updatedAt,
        updatedBy,
      })
      .run();
    this.#addViewers(familyId, id, document.sharing);
    this.#addReminders(familyId, id, document.reminders);
    this.#addPeriod(document, 1);
  }

  save(document: Document): string[] {
    const { familyId, current } = document;
    this.#updateContent(document);
    this.#db
      .update(documentPeriods)
      .set({ expiresOn: current.expiresOn })
      .where(and(eq(documentPeriods.familyId, familyId), eq(documentPeriods.id, current.id)))
      .run();
    // Every row anew, as an order can't change row by row under the unique position.
    const before = this.#deleteFiles(
      and(eq(documentFiles.familyId, familyId), eq(documentFiles.periodId, current.id)),
    );
    this.#addFiles(familyId, current);
    const kept = new Set(current.files.map((file) => file.id));
    return before.filter((file) => !kept.has(file.fileId)).flatMap(storedIdsOf);
  }

  renew(
    document: Document,
    { renewedBy, renewedAt }: Pick<EarlierPeriod, "renewedBy" | "renewedAt">,
  ): void {
    this.#updateContent(document);
    const closed = this.#db
      .update(documentPeriods)
      .set({ renewedBy, renewedAt })
      .where(
        and(
          eq(documentPeriods.familyId, document.familyId),
          eq(documentPeriods.documentId, document.id),
          isNull(documentPeriods.renewedAt),
        ),
      )
      .returning({ number: documentPeriods.number })
      .get();
    if (closed === undefined) throw new Error(`Document ${document.id} has no current period`);
    this.#addPeriod(document, closed.number + 1);
  }

  changeSharing(familyId: string, documentId: string, sharing: DocumentSharing): void {
    this.#db
      .update(documents)
      .set({ sharing: sharing.kind })
      .where(and(eq(documents.familyId, familyId), eq(documents.id, documentId)))
      .run();
    this.#db
      .delete(documentViewers)
      .where(
        and(eq(documentViewers.familyId, familyId), eq(documentViewers.documentId, documentId)),
      )
      .run();
    this.#addViewers(familyId, documentId, sharing);
  }

  changeReminders(familyId: string, documentId: string, reminders: DocumentReminders): void {
    this.#deleteReminders(familyId, documentId);
    this.#addReminders(familyId, documentId, reminders);
  }

  delete(familyId: string, documentId: string): string[] {
    return this.#delete(familyId, documentId);
  }

  deleteAll(familyId: string): string[] {
    return this.#delete(familyId);
  }

  holdsFile(familyId: string, storedFileId: string): boolean {
    const row = this.#db
      .select({ fileId: documentFiles.fileId })
      .from(documentFiles)
      .where(
        and(
          eq(documentFiles.familyId, familyId),
          or(
            eq(documentFiles.fileId, storedFileId),
            eq(documentFiles.thumbnailFileId, storedFileId),
            eq(documentFiles.displayFileId, storedFileId),
          ),
        ),
      )
      .get();
    return row !== undefined;
  }

  storageUse(familyId: string): AddedFilesUse[] {
    // The copies add to the bytes but not to the count, which is of the files members added.
    const thumbnails = alias(storedFiles, "thumbnails");
    const displays = alias(storedFiles, "displays");
    return this.#db
      .select({
        memberId: documentFiles.addedBy,
        bytes: sum(
          sql`${documentFiles.size} + coalesce(${thumbnails.size}, 0) + coalesce(${displays.size}, 0)`,
        ).mapWith(Number),
        fileCount: count(),
      })
      .from(documentFiles)
      .leftJoin(thumbnails, eq(thumbnails.id, documentFiles.thumbnailFileId))
      .leftJoin(displays, eq(displays.id, documentFiles.displayFileId))
      .where(eq(documentFiles.familyId, familyId))
      .groupBy(documentFiles.addedBy)
      .all();
  }

  /** Deletes one document, or every one of the family, children first for the foreign keys. */
  #delete(familyId: string, documentId?: string): string[] {
    const periodsDeleted = and(
      eq(documentPeriods.familyId, familyId),
      documentId === undefined ? undefined : eq(documentPeriods.documentId, documentId),
    );
    const deletedFiles = this.#deleteFiles(
      and(
        eq(documentFiles.familyId, familyId),
        inArray(
          documentFiles.periodId,
          this.#db.select({ id: documentPeriods.id }).from(documentPeriods).where(periodsDeleted),
        ),
      ),
    );
    this.#db.delete(documentPeriods).where(periodsDeleted).run();
    this.#db
      .delete(documentViewers)
      .where(
        and(
          eq(documentViewers.familyId, familyId),
          documentId === undefined ? undefined : eq(documentViewers.documentId, documentId),
        ),
      )
      .run();
    this.#deleteReminders(familyId, documentId);
    this.#db
      .delete(documents)
      .where(
        and(
          eq(documents.familyId, familyId),
          documentId === undefined ? undefined : eq(documents.id, documentId),
        ),
      )
      .run();
    return deletedFiles.flatMap(storedIdsOf);
  }

  /** Of one document, or of every one of the family. */
  #deleteReminders(familyId: string, documentId?: string): void {
    for (const table of [documentReminders, documentRemindedMembers]) {
      this.#db
        .delete(table)
        .where(ofDocument(table, familyId, documentId))
        .run();
    }
  }

  #deleteFiles(condition: SQL | undefined): FileRow[] {
    return this.#db.delete(documentFiles).where(condition).returning().all();
  }

  #updateContent(document: Document): void {
    const { id, familyId, title, category, note, version, updatedAt, updatedBy } = document;
    this.#db
      .update(documents)
      .set({ title, category, note, version, updatedAt, updatedBy })
      .where(and(eq(documents.familyId, familyId), eq(documents.id, id)))
      .run();
  }

  #addPeriod({ id: documentId, familyId, current }: Document, number: number): void {
    this.#db
      .insert(documentPeriods)
      .values({ id: current.id, familyId, documentId, number, expiresOn: current.expiresOn })
      .run();
    this.#addFiles(familyId, current);
  }

  #addFiles(familyId: string, period: DocumentPeriod): void {
    this.#db
      .insert(documentFiles)
      .values(
        period.files.map(({ id, name, mediaType, size, addedBy, copies }, position) => ({
          fileId: id,
          familyId,
          periodId: period.id,
          position,
          name,
          mediaType,
          size,
          addedBy,
          thumbnailFileId: copies?.thumbnailId ?? null,
          displayFileId: copies?.displayId ?? null,
          width: copies?.width ?? null,
          height: copies?.height ?? null,
        })),
      )
      .run();
  }

  #addViewers(familyId: string, documentId: string, sharing: DocumentSharing): void {
    if (sharing.kind !== "chosen") return;
    this.#db
      .insert(documentViewers)
      .values(sharing.memberIds.map((memberId) => ({ familyId, documentId, memberId })))
      .run();
  }

  #addReminders(
    familyId: string,
    documentId: string,
    { choices, memberIds }: DocumentReminders,
  ): void {
    if (choices.length > 0) {
      this.#db
        .insert(documentReminders)
        .values(choices.map((choice) => ({ familyId, documentId, choice })))
        .run();
    }
    if (memberIds.length > 0) {
      this.#db
        .insert(documentRemindedMembers)
        .values(memberIds.map((memberId) => ({ familyId, documentId, memberId })))
        .run();
    }
  }

  /** Reads the reminders of one document, or of every one of the family, and answers each one's. */
  #reminders(familyId: string, documentId?: string): (documentId: string) => DocumentReminders {
    const choices = Map.groupBy(
      this.#db
        .select()
        .from(documentReminders)
        .where(ofDocument(documentReminders, familyId, documentId))
        .all(),
      (row) => row.documentId,
    );
    const members = Map.groupBy(
      this.#db
        .select()
        .from(documentRemindedMembers)
        .where(ofDocument(documentRemindedMembers, familyId, documentId))
        .all(),
      (row) => row.documentId,
    );
    return (id) => {
      const chosen = new Set(choices.get(id)?.map((row) => row.choice));
      return {
        choices: REMINDER_CHOICES.filter((choice) => chosen.has(choice)),
        memberIds: members.get(id)?.map((row) => row.memberId) ?? [],
      };
    };
  }

  #viewersOf(familyId: string, documentId: string): readonly string[] {
    const viewers = this.#viewersByDocument(
      and(eq(documentViewers.familyId, familyId), eq(documentViewers.documentId, documentId)),
    );
    return viewers.get(documentId) ?? [];
  }

  #viewersByDocument(condition: SQL | undefined): Map<string, string[]> {
    const rows = this.#db.select().from(documentViewers).where(condition).all();
    const byDocument = new Map<string, string[]>();
    for (const { documentId, memberId } of rows) {
      const viewers = byDocument.get(documentId);
      if (viewers === undefined) byDocument.set(documentId, [memberId]);
      else viewers.push(memberId);
    }
    return byDocument;
  }

  #filesByPeriod(familyId: string, periodIds: readonly string[]): Map<string, DocumentFile[]> {
    const rows = this.#db
      .select()
      .from(documentFiles)
      .where(and(eq(documentFiles.familyId, familyId), inArray(documentFiles.periodId, periodIds)))
      .orderBy(asc(documentFiles.position))
      .all();
    const byPeriod = new Map<string, DocumentFile[]>();
    for (const row of rows) {
      const files = byPeriod.get(row.periodId);
      if (files === undefined) byPeriod.set(row.periodId, [fileOf(row)]);
      else files.push(fileOf(row));
    }
    return byPeriod;
  }
}

function isCurrentPeriodOf(documentId: typeof documents.id): SQL | undefined {
  return and(eq(documentPeriods.documentId, documentId), isNull(documentPeriods.renewedAt));
}

function ofDocument(
  table: typeof documentReminders | typeof documentRemindedMembers,
  familyId: string,
  documentId?: string,
): SQL | undefined {
  return and(
    eq(table.familyId, familyId),
    documentId === undefined ? undefined : eq(table.documentId, documentId),
  );
}

function detailsOf(
  row: DocumentRow,
  viewerIds: readonly string[],
): Omit<Document, "current" | "reminders"> {
  const { sharing, ...details } = row;
  return {
    ...details,
    sharing: sharing === "chosen" ? { kind: sharing, memberIds: viewerIds } : { kind: sharing },
  };
}

function fileOf(row: FileRow): DocumentFile {
  const { fileId, name, mediaType, size, addedBy } = row;
  const { thumbnailFileId, displayFileId, width, height } = row;
  return {
    id: fileId,
    name,
    mediaType,
    size,
    addedBy,
    copies:
      thumbnailFileId === null || displayFileId === null || width === null || height === null
        ? null
        : { thumbnailId: thumbnailFileId, displayId: displayFileId, width, height },
  };
}

/** The stored files a row keeps: the original and its copies. */
function storedIdsOf({ fileId, thumbnailFileId, displayFileId }: FileRow): string[] {
  return [fileId, thumbnailFileId, displayFileId].filter((id) => id !== null);
}
