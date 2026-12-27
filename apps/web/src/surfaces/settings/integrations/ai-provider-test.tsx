import type { AiProviderTest, AiProviderTestResult } from "@nothomealone/contracts";
import { Alert, Icon } from "@nothomealone/design-system";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useTestAiProvider } from "../../../api/ai-provider.ts";
import { aiProviderErrorKey, useFailureWords, type ProviderPlace } from "./ai-provider-words.ts";

/** One test at a time: starting, stopping or forgetting one drops what the last one showed. */
export function useConnectionTest() {
  const test = useTestAiProvider();
  const { reset } = test;
  const running = useRef<AbortController>(undefined);

  useEffect(() => () => running.current?.abort(), []);

  /** Stops a running test, whose end is then no longer shown, and drops a shown result. */
  function forget() {
    running.current?.abort();
    reset();
  }

  function start(connection: AiProviderTest, onPassed?: () => void) {
    forget();
    const controller = new AbortController();
    running.current = controller;
    test.mutate(
      { connection, signal: controller.signal },
      {
        onSuccess: ({ passed }) => {
          if (passed) onPassed?.();
        },
      },
    );
  }

  return {
    isRunning: test.isPending,
    result: test.data,
    error: test.error,
    start,
    forget,
  };
}

export type ConnectionTest = ReturnType<typeof useConnectionTest>;

interface TestOutcomeProps {
  readonly test: ConnectionTest;
  /** Where the tested connection leads. */
  readonly place: ProviderPlace;
  /** Whether a passed test leaves the admin to turn the provider on. */
  readonly canTurnOn: boolean;
}

/** What the test is doing, or how it went; nothing before the first one. */
export function TestOutcome({ test, place, canTurnOn }: TestOutcomeProps) {
  const { t } = useTranslation();
  if (test.isRunning) {
    return (
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-lg border border-solid border-border bg-popover px-3 py-2.5"
      >
        <Icon
          name="loader-circle"
          size={16}
          className="mt-0.5 flex-none animate-spin text-muted-foreground"
        />
        <div className="min-w-0 flex-1">
          <p className="m-0 type-body-sm font-semibold text-foreground">
            {t("settings.integrations.aiProvider.testing.title")}
          </p>
          <p className="m-0 type-body-sm text-muted-foreground">
            {t("settings.integrations.aiProvider.testing.body")}
          </p>
        </div>
      </div>
    );
  }
  if (test.error !== null) {
    return <Alert tone="danger">{t(aiProviderErrorKey(test.error))}</Alert>;
  }
  return test.result === undefined ? null : (
    <TestResult result={test.result} place={place} canTurnOn={canTurnOn} />
  );
}

function TestResult({
  result,
  place,
  canTurnOn,
}: Omit<TestOutcomeProps, "test"> & { readonly result: AiProviderTestResult }) {
  const { t, i18n } = useTranslation();
  const failureWords = useFailureWords();
  if (!result.passed) {
    const { title, body } = failureWords(result.failure ?? "answer-not-usable", place);
    return (
      <Alert tone="danger" title={title}>
        {body}
      </Alert>
    );
  }
  // Always with a decimal: "1,0 sekundy" fits the Polish sentence, "1 sekunda" doesn't.
  const time = new Intl.NumberFormat(i18n.language, {
    style: "unit",
    unit: "second",
    unitDisplay: "long",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.max(result.milliseconds, 100) / 1000);
  return (
    <Alert tone="success" title={t("settings.integrations.aiProvider.passed.title")}>
      {t("settings.integrations.aiProvider.passed.body", { time })}
      {canTurnOn ? ` ${t("settings.integrations.aiProvider.passed.canTurnOn")}` : null}
    </Alert>
  );
}
