import {
  problemTypes,
  type AiProvider,
  type AiProviderConnection,
  type AiProviderFailure,
} from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { problemTypeOf } from "../../../shell/errors.ts";
import { localDay } from "../../../shell/format-moment.ts";
import { connectionErrorKey, useFormatDate } from "../../../shell/connections/connection-words.ts";

/** Where a provider is reached, which says who gets the sentences. */
export type ProviderPlace = Pick<AiProviderConnection, "kind" | "address" | "homeNetwork">;

/** Who gets the sentences: nobody outside the home, a company with data terms, or an operator. */
export type Recipient =
  | { readonly kind: "home" }
  | { readonly kind: "company"; readonly name: string; readonly termsUrl: string }
  | { readonly kind: "operator"; readonly name: string };

export function recipientOf({ kind, address, homeNetwork }: ProviderPlace): Recipient {
  if (kind === "claude") {
    return {
      kind: "company",
      name: "Anthropic",
      termsUrl:
        "https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data",
    };
  }
  if (homeNetwork) return { kind: "home" };
  const host = hostOf(address);
  return host === "api.openai.com"
    ? {
        kind: "company",
        name: "OpenAI",
        termsUrl: "https://developers.openai.com/api/docs/guides/your-data",
      }
    : { kind: "operator", name: host };
}

function hostOf(address: string | null): string {
  return address === null ? "" : new URL(address).hostname;
}

/** What the screen calls the provider: the product's name, or the model's at any other address. */
export function providerName(provider: ProviderPlace & Pick<AiProvider, "model">): string {
  if (provider.kind === "claude") return "Claude";
  const recipient = recipientOf(provider);
  return recipient.kind === "company" ? recipient.name : provider.model;
}

/** The failures whose advice differs for an address in the home network. */
const differAtHome: ReadonlySet<AiProviderFailure> = new Set([
  "address-not-allowed",
  "unreachable",
  "timed-out",
]);

/** What went wrong with a call to the provider, and what to do about it. */
export function useFailureWords() {
  const { t } = useTranslation();
  return (failure: AiProviderFailure, place: ProviderPlace) => {
    const words = `settings.integrations.aiProvider.failures.${failure}`;
    const recipient = recipientOf(place);
    const to = recipient.kind === "home" ? hostOf(place.address) : recipient.name;
    const body = place.homeNetwork && differAtHome.has(failure) ? "homeBody" : "body";
    return { title: t(`${words}.title`, { to }), body: t(`${words}.${body}`) };
  };
}

/** Since when calls fail, to follow "since": "08:15" for today, else "3 December". */
export function useFormatSince(): (iso: string) => string {
  const { i18n } = useTranslation();
  const formatDate = useFormatDate();
  return (iso) => {
    const since = new Date(iso);
    return localDay(since) === localDay(new Date())
      ? new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(since)
      : formatDate(iso);
  };
}

/** The `common` key of the words for a test, a list of models or a change that didn't go through. */
export function aiProviderErrorKey(error: unknown): string {
  return problemTypeOf(error) === problemTypes.aiProviderNotTested
    ? "settings.integrations.aiProvider.notTested"
    : connectionErrorKey(error);
}
