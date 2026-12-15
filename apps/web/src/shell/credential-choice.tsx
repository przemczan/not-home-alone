import { Icon, RadioGroup } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { passkeysSupported } from "../api/passkey-ceremony.ts";

interface CredentialChoiceProps {
  readonly value: "passkey" | "password";
  readonly onChange: (value: "passkey" | "password") => void;
}

/**
 * How a new member signs in, on their set-up link or when joining: a passkey the browser makes, or
 * a password, each a radio card. A browser that can't use passkeys says so, and leaves only the
 * password.
 */
export function CredentialChoice({ value, onChange }: CredentialChoiceProps) {
  const { t } = useTranslation("accounts");
  const [supported] = useState(passkeysSupported);
  return (
    <RadioGroup
      label={t("credentialChoice.label")}
      variant="card"
      value={value}
      onChange={(chosen) => {
        onChange(chosen === "passkey" ? "passkey" : "password");
      }}
      options={[
        {
          value: "passkey",
          label: t("credentialChoice.passkey"),
          icon: <Icon name="key-round" size={20} />,
          description: supported
            ? t("credentialChoice.passkeyHint")
            : t("credentialChoice.unsupported"),
          disabled: !supported,
        },
        {
          value: "password",
          label: t("credentialChoice.password"),
          icon: <Icon name="lock" size={20} />,
          description: t("credentialChoice.passwordHint"),
        },
      ]}
    />
  );
}
