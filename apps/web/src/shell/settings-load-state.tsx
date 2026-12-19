import { Card, ErrorState, LoadingState, Section } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

/** The part of a TanStack query a group's load state reads. */
interface LoadingQuery {
  readonly isError: boolean;
  readonly isFetching: boolean;
  readonly refetch: () => unknown;
}

interface SettingsLoadStateProps {
  readonly title: string;
  readonly description?: string | undefined;
  readonly query: LoadingQuery;
  /** What failed, in the screen's language: "Couldn't load the family settings." */
  readonly loadFailed: string;
  /** How many row-sized skeletons stand in for the group's fields or rows. */
  readonly rows?: number;
}

/**
 * A Settings group while its data loads or after it failed to: the same Section and Card the group
 * fills once loaded, holding skeletons or the error with "Try again", so nothing jumps.
 */
export function SettingsLoadState({
  title,
  description,
  query,
  loadFailed,
  rows = 2,
}: SettingsLoadStateProps) {
  const { t } = useTranslation();
  return (
    <Section title={title} description={description}>
      <Card>
        {query.isError ? (
          <ErrorState
            title={loadFailed}
            retryLabel={t("settings.states.tryAgain")}
            retrying={query.isFetching}
            onRetry={() => {
              void query.refetch();
            }}
          />
        ) : (
          <LoadingState
            label={t("settings.states.loading", { what: title })}
            rows={rows}
            slowMessage={t("settings.states.slow")}
          />
        )}
      </Card>
    </Section>
  );
}
