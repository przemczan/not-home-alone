import { Alert, PageHeader, PageLayout } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { tasksPath, taskPath } from "./paths.ts";
import { TaskForm } from "./task-form.tsx";
import { BackLink } from "./task-parts.tsx";
import { mayEdit } from "./task-rules.ts";
import { useTaskViewer } from "./use-task-viewer.ts";

/** Makes a task, then opens it; a member who may only view is told so instead of a form. */
export function NewTaskPage() {
  const { t } = useTranslation("tasks");
  const navigate = useNavigate();
  const viewer = useTaskViewer();

  return (
    <PageLayout width="narrow">
      <PageHeader eyebrow={<BackLink />} title={t("form.newTitle")} />
      {viewer === undefined ? null : mayEdit(viewer) ? (
        <TaskForm
          onSaved={(task) => {
            void navigate({ to: taskPath(task.id) });
          }}
          onCancel={() => {
            void navigate({ to: tasksPath });
          }}
        />
      ) : (
        <Alert tone="danger">{t("errors.modulePermissionTooLow", { ns: "common" })}</Alert>
      )}
    </PageLayout>
  );
}
