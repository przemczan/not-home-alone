import { Alert, Button, Dialog, useToast } from "@nothomealone/design-system";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { tasksPath } from "./paths.ts";
import { TaskForm } from "./task-form.tsx";
import { mayEdit } from "./task-rules.ts";
import { TasksPage } from "./tasks-page.tsx";
import { useTaskViewer } from "./use-task-viewer.ts";

/**
 * Leaves the new task's address: back to the screen it was opened from, the list; or, opened by
 * its address alone, on to the list in place of this entry.
 */
function useLeave(): () => void {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  return () => {
    if (canGoBack) {
      router.history.back();
      return;
    }
    void navigate({ to: tasksPath, replace: true });
  };
}

/**
 * Makes a task in the form dialog over the list. Closing it goes back to the list, and so does
 * saving it, where the new task now shows, with a toast that says so; a member who may only view
 * is told so instead of a form.
 */
export function NewTaskPage() {
  const { t } = useTranslation("tasks");
  const viewer = useTaskViewer();
  const toast = useToast();
  const leave = useLeave();

  return (
    <>
      <TasksPage />
      {viewer === undefined ? null : mayEdit(viewer) ? (
        <TaskForm
          onSaved={(task) => {
            toast.show({ tone: "success", title: t("toast.added", { title: task.title }) });
            leave();
          }}
          onClose={leave}
        />
      ) : (
        <Dialog
          open
          title={t("form.newTitle")}
          closeLabel={t("task.close")}
          onClose={leave}
          actions={
            <Button variant="secondary" onClick={leave}>
              {t("task.close")}
            </Button>
          }
        >
          <Alert tone="danger">{t("errors.modulePermissionTooLow", { ns: "common" })}</Alert>
        </Dialog>
      )}
    </>
  );
}
