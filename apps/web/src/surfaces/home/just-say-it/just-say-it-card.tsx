import {
  problemTypes,
  SENTENCE_MAX_LENGTH,
  type SentTo,
  type Suggestion,
} from "@nothomealone/contracts";
import { Button, Card, cn, Icon, Textarea, useToast } from "@nothomealone/design-system";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../../api/client.ts";
import { useJustSayIt, useSuggestFromSentence } from "../../../api/just-say-it.ts";
import { commonErrorKey, problemTypeOf } from "../../../shell/errors.ts";
import { useOnline } from "../../../shell/use-online.ts";
import { SuggestionsDialog } from "./suggestions-dialog.tsx";

/** Who reads the sentence, by name; undefined for a model in the home network. */
function receiverName({ receiver, host }: SentTo): string | undefined {
  switch (receiver) {
    case "claude":
      return "Claude";
    case "openai":
      return "OpenAI";
    default:
      return host ?? undefined;
  }
}

/** The key of the words for a sentence that got no answer (docs/integrations/ai-provider.md). */
function failureKey(error: unknown): string {
  switch (problemTypeOf(error)) {
    case problemTypes.aiProviderOff:
      return "justSayIt.failures.off";
    case problemTypes.aiProviderChanged:
      return "justSayIt.failures.changed";
    case problemTypes.aiProviderNotAnswering:
      return "justSayIt.failures.notAnswering";
    case problemTypes.aiProviderNeedsAdmin:
      return "justSayIt.failures.needsAdmin";
    case problemTypes.aiAnswerNotUsable:
      return "justSayIt.failures.notUsable";
    case problemTypes.rateLimited:
      return "justSayIt.failures.tooManyTries";
    default:
      return commonErrorKey(error);
  }
}

/**
 * "Just say it" on Today (docs/integrations/ai-provider.md#just-say-it): a sentence in, suggestions
 * out. It shows while the member may use it, and keeps a sentence typed before that ended.
 */
export function JustSayItCard() {
  const { data } = useJustSayIt();
  const [text, setText] = useState("");
  const sentTo = data?.available === true ? data.sentTo : null;
  if (sentTo === null && text === "") return null;
  return (
    <SentenceCard
      text={text}
      onTextChange={setText}
      sentTo={sentTo}
      needsAdmin={data?.needsAdmin === true}
    />
  );
}

function SentenceCard({
  text,
  onTextChange,
  sentTo,
  needsAdmin,
}: {
  readonly text: string;
  readonly onTextChange: (text: string) => void;
  /** Null once the member may no longer use it. */
  readonly sentTo: SentTo | null;
  readonly needsAdmin: boolean;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const online = useOnline();
  const suggest = useSuggestFromSentence();
  const { error, reset } = suggest;
  const [suggestions, setSuggestions] = useState<readonly Suggestion[]>();
  const call = useRef<AbortController>(undefined);
  const card = useRef<HTMLElement>(null);
  const messageId = useId();

  // Leaving the page ends the call.
  useEffect(
    () => () => {
      call.current?.abort();
    },
    [],
  );

  const isLimited = problemTypeOf(error) === problemTypes.rateLimited;
  const retryAt = isLimited && error instanceof ApiProblem ? error.retryAt : undefined;
  useEffect(() => {
    if (retryAt === undefined) return undefined;
    const timer = window.setTimeout(reset, Math.max(0, retryAt - Date.now()));
    return () => {
      window.clearTimeout(timer);
    };
  }, [retryAt, reset]);

  const sentence = text.trim();
  const isTooLong = sentence.length > SENTENCE_MAX_LENGTH;
  const canSuggest =
    sentTo !== null &&
    sentence !== "" &&
    online &&
    !isTooLong &&
    !needsAdmin &&
    !isLimited &&
    !suggest.isPending;

  function send() {
    if (!canSuggest) return;
    const controller = new AbortController();
    call.current = controller;
    suggest.mutate(
      { sentence, sentTo, signal: controller.signal },
      {
        onSuccess: (answer) => {
          if (answer.suggestions.length === 0) return;
          // The dialog gives the focus back here: its opener may be disabled by then.
          card.current?.focus();
          setSuggestions(answer.suggestions);
        },
      },
    );
  }

  function stop() {
    call.current?.abort();
    // Forgets the call, so its ending shows no error.
    reset();
  }

  const name = sentTo === null ? undefined : receiverName(sentTo);
  const readBy = name === undefined ? t("justSayIt.staysHome") : t("justSayIt.goesTo", { name });
  const byHand = t(sentence === "" ? "justSayIt.byHandEmpty" : "justSayIt.byHand");
  let problem: { readonly text: string; readonly hint: string } | undefined;
  if (sentTo === null) {
    problem = { text: t("justSayIt.failures.off"), hint: byHand };
  } else if (isTooLong) {
    problem = {
      text: t("justSayIt.tooLong", { count: sentence.length, max: SENTENCE_MAX_LENGTH }),
      hint: t("justSayIt.tooLongHint"),
    };
  } else if (needsAdmin) {
    problem = { text: t("justSayIt.failures.needsAdmin"), hint: byHand };
  } else if (suggest.isError) {
    const isChanged = problemTypeOf(error) === problemTypes.aiProviderChanged;
    problem = { text: t(failureKey(error)), hint: isChanged ? readBy : byHand };
  } else if (suggest.data?.suggestions.length === 0) {
    problem = {
      text: t("justSayIt.failures.nothingFound"),
      hint: t("justSayIt.nothingFoundHint"),
    };
  }

  let message: ReactNode;
  if (suggest.isPending) {
    message = (
      <>
        <Icon name="loader-circle" size={16} className="mt-0.5 flex-none animate-spin" />
        {name === undefined ? t("justSayIt.readingHome") : t("justSayIt.reading", { name })}
      </>
    );
  } else if (!online) {
    message = t("justSayIt.offline");
  } else if (problem !== undefined) {
    message = (
      <>
        <Icon name="circle-alert" size={16} className="mt-0.5 flex-none" />
        <span>
          <strong className="font-semibold">{problem.text}</strong> {problem.hint}
        </span>
      </>
    );
  } else {
    message = readBy;
  }
  const showsProblem = problem !== undefined && online && !suggest.isPending;

  return (
    <Card padding="sm">
      <section
        ref={card}
        tabIndex={-1}
        aria-label={t("justSayIt.title")}
        className="flex flex-col gap-2 outline-none"
      >
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-start">
          <div className="relative min-w-0 flex-1">
            <Icon
              name="quote"
              size={16}
              className="pointer-events-none absolute top-3 left-3 text-subtle-foreground"
            />
            <Textarea
              aria-label={t("justSayIt.title")}
              aria-describedby={messageId}
              aria-invalid={showsProblem ? true : undefined}
              placeholder={t("justSayIt.placeholder")}
              rows={text === "" ? 1 : 3}
              className={cn(
                "max-h-60 resize-none py-2.5 pl-10 field-sizing-content",
                !online && "opacity-50",
              )}
              readOnly={suggest.isPending}
              value={text}
              onChange={(event) => {
                onTextChange(event.target.value);
                reset();
              }}
              onKeyDown={(event) => {
                // An Enter that ends an IME composition picks the word, never sends.
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
                  return;
                }
                event.preventDefault();
                send();
              }}
            />
          </div>
          {suggest.isPending ? (
            <Button variant="secondary" onClick={stop}>
              {t("justSayIt.stop")}
            </Button>
          ) : (
            <Button disabled={!canSuggest} onClick={send}>
              {t("justSayIt.suggest")}
            </Button>
          )}
        </div>
        <p
          id={messageId}
          role="status"
          className={cn(
            "m-0 flex items-start gap-2 type-body-sm",
            showsProblem ? "text-destructive-text" : "text-subtle-foreground",
          )}
        >
          {message}
        </p>
      </section>
      {suggestions === undefined ? null : (
        <SuggestionsDialog
          sentence={sentence}
          suggestions={suggestions}
          onAdded={(titles) => {
            setSuggestions(undefined);
            onTextChange("");
            reset();
            toast.show({
              tone: "success",
              title: t("justSayIt.added", { count: titles.length, titles: titles.join(", ") }),
            });
          }}
          onClose={() => {
            setSuggestions(undefined);
          }}
        />
      )}
    </Card>
  );
}
