import { problemTypes, type Assistant, type AssistantModule } from "@nothomealone/contracts";
import { Alert, FormDialog, useToast } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeOwnAssistant, type AssistantReach } from "../../../api/assistants.ts";
import { AssistantReachFields } from "../../../shell/connections/assistant-reach-fields.tsx";
import {
  ConnectionDetails,
  EndButton,
  OfflineAlert,
} from "../../../shell/connections/connection-parts.tsx";
import {
  connectionErrorKey,
  type ModuleName,
} from "../../../shell/connections/connection-words.ts";
import { problemTypeOf } from "../../../shell/errors.ts";
import { useOnline } from "../../../shell/use-online.ts";

interface AssistantDialogProps {
  readonly assistant: Assistant;
  readonly offered: readonly AssistantModule[];
  readonly moduleName: ModuleName;
  readonly onClose: () => void;
  /** Asks to end it, which the page confirms first. */
  readonly onEnd: () => void;
}

/** One of the member's assistants: what it may use, changed at once, and its end. */
export function AssistantDialog({
  assistant,
  offered,
  moduleName,
  onClose,
  onEnd,
}: AssistantDialogProps) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const online = useOnline();
  const change = useChangeOwnAssistant();
  const [reach, setReach] = useState<AssistantReach>(assistant);
  // One ticked here may go off offer meanwhile, and then has no checkbox to untick.
  const modules = reach.modules.filter(
    (module) => offered.includes(module) || assistant.modules.includes(module),
  );
  const nothingTicked = modules.length === 0;

  function submit() {
    if (nothingTicked) return;
    change.mutate(
      {
        connectionId: assistant.id,
        reach: {
          modules,
          outsideCalendars: reach.outsideCalendars && modules.includes("calendar"),
        },
      },
      {
        onSuccess: ({ name }) => {
          toast.show({ tone: "success", title: t("assistants.saved", { name }) });
          onClose();
        },
      },
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={assistant.name}
      primary={{
        label: t("assistants.save"),
        loading: change.isPending,
        disabled: !online || nothingTicked,
      }}
      cancelLabel={t("settings.integrations.cancel", { ns: "common" })}
      closeLabel={t("settings.integrations.close", { ns: "common" })}
      destructive={<EndButton disabled={change.isPending} onEnd={onEnd} />}
      error={
        !online ? (
          <OfflineAlert />
        ) : nothingTicked ? (
          <p role="status" className="m-0 type-body-sm text-muted-foreground">
            {t("assistants.tickOne")}
          </p>
        ) : change.error === null ? null : (
          <Alert tone="danger">
            {problemTypeOf(change.error) === problemTypes.assistantModuleNotOffered
              ? t("assistants.notOffered")
              : t(connectionErrorKey(change.error), { ns: "common" })}
          </Alert>
        )
      }
      onSubmit={submit}
    >
      <ConnectionDetails connection={assistant} madeLabel={t("assistants.connected")} />
      <AssistantReachFields
        offered={offered}
        tickedBefore={assistant.modules}
        reach={{ ...reach, modules }}
        moduleName={moduleName}
        onChange={setReach}
      />
    </FormDialog>
  );
}
