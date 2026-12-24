import {
  documentDeletedEvent,
  documentHiddenEvent,
  DOCUMENTS_MODULE_KEY,
  documentsEvents,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  documentQueryKey,
  documentsExpiringSoonQueryKey,
  documentsListQueryKey,
} from "../../api/documents.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { DocumentPage, validateDocumentSearch } from "./document-page.tsx";
import { DocumentsPage } from "./documents-page.tsx";
import { NewDocumentPage } from "./new-document-page.tsx";
import { DocumentsTodayCard } from "./today-card.tsx";

type DocumentEventDefinition = (typeof documentsEvents)[number];

/**
 * The queries an event of the module makes out of date: the lists, the Today card's and that
 * document. Its id is read through the event's own schema, so a malformed event refetches the
 * lists alone rather than a made-up key.
 */
function documentQueries(definition: DocumentEventDefinition) {
  return (event: LiveEvent): readonly QueryKey[] => [
    documentsListQueryKey,
    documentsExpiringSoonQueryKey,
    ...ownQuery(definition, event),
  ];
}

function ownQuery(definition: DocumentEventDefinition, event: LiveEvent): readonly QueryKey[] {
  const parsed = definition.schema.safeParse(event);
  return parsed.success ? [documentQueryKey(parsed.data.documentId)] : [];
}

/** Documents: the list at `/documents`, a new one at `/documents/new`, each at `/documents/<id>`. */
export const documentsSurface: WebSurface = {
  key: DOCUMENTS_MODULE_KEY,
  navLabelKey: `${DOCUMENTS_MODULE_KEY}:name`,
  summaryKey: `${DOCUMENTS_MODULE_KEY}:summary`,
  navIcon: "files",
  todayCard: DocumentsTodayCard,
  routes: (parent) => {
    const documentsRoute = createRoute({
      getParentRoute: () => parent,
      path: "/",
      component: DocumentsPage,
    });
    // A fixed path wins over the document's, so "new" is never read as a document's id.
    const newDocumentRoute = createRoute({
      getParentRoute: () => parent,
      path: "new",
      component: NewDocumentPage,
    });
    const documentRoute = createRoute({
      getParentRoute: () => parent,
      path: "$documentId",
      validateSearch: validateDocumentSearch,
      component: DocumentRoute,
    });
    // Its return type is given, so the route's type doesn't depend on the component reading it.
    function DocumentRoute(): ReactNode {
      const { documentId } = documentRoute.useParams();
      const search = documentRoute.useSearch();
      // Keyed by the document, so an open form never carries over to another one.
      return <DocumentPage key={documentId} documentId={documentId} search={search} />;
    }
    return [documentsRoute, newDocumentRoute, documentRoute];
  },
  liveQueries: Object.fromEntries(
    documentsEvents.map((definition) => [definition.type, documentQueries(definition)]),
  ),
  // Hidden or deleted, its copy with every file goes, and so do the lists kept that may still name
  // it; an open page asks again and says so.
  liveRemovedQueries: Object.fromEntries(
    [documentHiddenEvent, documentDeletedEvent].map((definition) => [
      definition.type,
      documentQueries(definition),
    ]),
  ),
};
