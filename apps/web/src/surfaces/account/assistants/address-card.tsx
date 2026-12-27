import {
  Alert,
  Card,
  CopyField,
  Section,
  type CopyFieldMessages,
} from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { FactList, type Fact } from "../../../shell/fact-list.tsx";
import { whoCanConnect } from "./who-can-connect.ts";

/** Why Claude can't reach the server from the internet, by what the address tells. */
const reasonKeys = {
  "home-only": "assistants.reach.homeOnly",
  tailnet: "assistants.reach.tailnet",
  "other-port": "assistants.reach.otherPort",
} as const;

/** The address to give an assistant, and which assistants can use it. */
export function AddressCard({ address }: { readonly address: string }) {
  const { t } = useTranslation("accounts");
  const who = whoCanConnect(address);
  const messages: CopyFieldMessages = {
    copy: () => t("assistants.copyAddress"),
    copied: t("assistants.copied"),
    failed: () => t("assistants.copyFailed"),
  };
  const cloud: Fact = {
    icon: "globe",
    title: t("assistants.cloud"),
    text: t("assistants.cloudHint"),
  };
  const computer: Fact = {
    icon: "laptop",
    title: t("assistants.computer"),
    text: t("assistants.computerHint"),
  };
  return (
    <Section title={t("assistants.connectOne")}>
      <Card>
        <div className="flex min-w-0 flex-col gap-4">
          <CopyField label={t("assistants.address")} value={address} messages={messages} />
          {who.kind === "nobody" ? (
            <Alert tone="warning" live={false} title={t("assistants.reach.notSecure")}>
              {t("assistants.reach.notSecureBody")}
            </Alert>
          ) : who.kind === "apps-on-a-computer" ? (
            <>
              <Alert tone="warning" live={false} title={t("assistants.reach.cloudCannot")}>
                {t(reasonKeys[who.reason], { host: who.host, port: who.port })}
              </Alert>
              <FactList facts={[computer]} />
            </>
          ) : (
            <FactList facts={[cloud, computer]} />
          )}
        </div>
      </Card>
    </Section>
  );
}
