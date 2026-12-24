import type { FamilyDocument } from "@nothomealone/contracts";
import { Alert, Button, Dialog, useToast } from "@nothomealone/design-system";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { NewDocumentForm } from "./document-form.tsx";
import { DocumentsPage } from "./documents-page.tsx";
import { documentPath, documentsPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/**
 * Adds a document in the form dialog over the list. Once added, its own page takes this one's
 * place, with a toast that offers to share it; a member who may only view is told so instead.
 */
export function NewDocumentPage() {
  const { t } = useTranslation("documents");
  const canEdit = useCanEdit();
  const toast = useToast();
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();

  function leave() {
    if (canGoBack) router.history.back();
    else void navigate({ to: documentsPath, replace: true });
  }

  function added(document: FamilyDocument) {
    const to = documentPath(document.id);
    void navigate({ to, replace: true });
    const toastId = toast.show({
      tone: "success",
      title: t("toast.added", { title: document.title }),
      description: t("toast.addedHint"),
      action: (
        <Button
          variant="secondary"
          onClick={() => {
            toast.dismiss(toastId);
            // By its address: the router's types don't know a surface's own search (paths.ts).
            router.history.push(`${to}?share=true`);
          }}
        >
          {t("toast.share")}
        </Button>
      ),
    });
  }

  return (
    <>
      <DocumentsPage />
      {canEdit ? (
        <NewDocumentForm onAdded={added} onClose={leave} />
      ) : (
        <Dialog
          open
          title={t("form.newTitle")}
          closeLabel={t("form.close")}
          onClose={leave}
          actions={
            <Button variant="secondary" onClick={leave}>
              {t("form.close")}
            </Button>
          }
        >
          <Alert tone="danger">{t("errors.modulePermissionTooLow", { ns: "common" })}</Alert>
        </Dialog>
      )}
    </>
  );
}
