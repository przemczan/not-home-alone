import {
  CHAT_HISTORY_CLEARING_AGE_DAYS,
  CHAT_MODULE_KEY,
  chatHistoryClearings,
  problemTypes,
  type ChatHistoryClearing,
  type ChatHistoryClearingSize,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Dialog,
  Icon,
  LoadingState,
  RadioGroup,
  Section,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useChatHistoryClearingSize, useClearChatHistory } from "../../api/chat.ts";
import { useModules } from "../../api/modules.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { moduleAccess } from "../../shell/surfaces.ts";
import { formatBytesToRead } from "../../shell/units.ts";

const days = CHAT_HISTORY_CLEARING_AGE_DAYS;

/**
 * "Clear chat history": an admin frees space by deleting chat's old files, its old messages with
 * their files, or every conversation, from the whole family. Shown only while chat is on.
 */
export function ClearChatHistorySection() {
  const { t } = useTranslation();
  const modules = useModules();
  const [clearing, setClearing] = useState<ChatHistoryClearing>("old-files");
  const [confirming, setConfirming] = useState(false);

  if (!modules.isSuccess || moduleAccess(CHAT_MODULE_KEY, modules.data.modules) !== "open") {
    return null;
  }

  return (
    <Section
      title={t("settings.files.clearChat.title")}
      description={t("settings.files.clearChat.intro")}
    >
      <Card
        footer={
          <div className="flex items-center justify-end gap-3">
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={14} />}
              onClick={() => {
                setConfirming(true);
              }}
            >
              {t("settings.files.clearChat.open")}
            </Button>
          </div>
        }
      >
        <RadioGroup
          label={t("settings.files.clearChat.choice")}
          value={clearing}
          onChange={(value) => {
            const chosen = chatHistoryClearings.find((candidate) => candidate === value);
            if (chosen !== undefined) setClearing(chosen);
          }}
          options={chatHistoryClearings.map((value) => ({
            value,
            label: t(`settings.files.clearChat.${value}.label`, { days }),
            description: t(`settings.files.clearChat.${value}.description`, { days }),
          }))}
        />
      </Card>
      {confirming ? (
        <ClearChatHistoryDialog
          clearing={clearing}
          onClose={() => {
            setConfirming(false);
          }}
        />
      ) : null}
    </Section>
  );
}

/** "2 files (3 MB), 5 messages and 1 conversation": what a clearing takes, the parts it has. */
function sizeText(size: ChatHistoryClearingSize, t: TFunction, language: string): string {
  const parts = [
    size.fileCount === 0
      ? undefined
      : t("settings.files.clearChat.files", {
          count: size.fileCount,
          size: formatBytesToRead(size.bytes, language),
        }),
    size.messageCount === 0
      ? undefined
      : t("settings.files.clearChat.messages", { count: size.messageCount }),
    size.conversationCount === 0
      ? undefined
      : t("settings.files.clearChat.conversations", { count: size.conversationCount }),
  ].filter((part) => part !== undefined);
  return new Intl.ListFormat(language, { type: "conjunction" }).format(parts);
}

function isEmpty(size: ChatHistoryClearingSize): boolean {
  return size.fileCount === 0 && size.messageCount === 0 && size.conversationCount === 0;
}

function clearErrorOf(error: unknown, t: TFunction): string {
  const type = problemTypeOf(error);
  if (type === problemTypes.forbidden) return t("settings.files.clearChat.forbidden");
  if (type === problemTypes.recentSignInRequired)
    return t("settings.files.clearChat.confirmNeeded");
  return t(commonErrorKey(error));
}

/**
 * Measures the clearing first, then asks before it: what it deletes, that it can't be undone, and
 * for `everything` an explicit "I understand". Nothing to clear offers no Clear button. Rendered
 * only while open.
 */
function ClearChatHistoryDialog({
  clearing,
  onClose,
}: {
  readonly clearing: ChatHistoryClearing;
  readonly onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const toast = useToast();
  const size = useChatHistoryClearingSize(clearing);
  const clear = useClearChatHistory();
  const [understood, setUnderstood] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);

  const measured = size.isSuccess ? size.data : undefined;
  const canClear = measured !== undefined && !isEmpty(measured);
  const needsUnderstanding = clearing === "everything";

  function confirm() {
    // A failure stays in the dialog, which shows it.
    clear.mutate(clearing, {
      onSuccess: (took) => {
        toast.show({
          tone: "success",
          title: isEmpty(took)
            ? t("settings.files.clearChat.clearedNothing")
            : t("settings.files.clearChat.cleared", { what: sizeText(took, t, language) }),
        });
        onClose();
      },
    });
  }

  return (
    <Dialog
      open
      tone="danger"
      title={t("settings.files.clearChat.dialog.title")}
      closeLabel={t("settings.files.clearChat.dialog.close")}
      initialFocus={cancel}
      onClose={onClose}
      actions={
        <>
          <Button ref={cancel} variant="secondary" onClick={onClose}>
            {t("settings.files.clearChat.dialog.cancel")}
          </Button>
          {canClear ? (
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={14} />}
              loading={clear.isPending}
              disabled={needsUnderstanding && !understood}
              onClick={confirm}
            >
              {t("settings.files.clearChat.dialog.confirm")}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {size.isPending ? (
          <LoadingState label={t("settings.files.clearChat.dialog.measuring")} rows={1} />
        ) : size.isError ? (
          <Alert tone="danger">{t(commonErrorKey(size.error))}</Alert>
        ) : measured === undefined || isEmpty(measured) ? (
          <p className="m-0 type-body text-foreground">
            {t(`settings.files.clearChat.${clearing}.nothing`, { days })}
          </p>
        ) : (
          <>
            <p className="m-0 type-body text-foreground">
              {t(`settings.files.clearChat.${clearing}.body`, {
                days,
                what: sizeText(measured, t, language),
              })}
            </p>
            {needsUnderstanding ? (
              <Checkbox
                checked={understood}
                onChange={setUnderstood}
                label={t("settings.files.clearChat.everything.understand")}
              />
            ) : null}
          </>
        )}
        {clear.isError ? <Alert tone="danger">{clearErrorOf(clear.error, t)}</Alert> : null}
      </div>
    </Dialog>
  );
}
