import { problemTypes, type ModuleEntry } from "@nothomealone/contracts";
import { Alert, Card, PageHeader, Switch } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useModules, useSwitchModule } from "../../api/modules.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { NotAvailable } from "../../shell/module-gate.tsx";
import type { WebSurface } from "../../shell/surfaces.ts";
import { SettingsSections } from "./settings-sections.tsx";

/** Settings › Modules: an admin switches each module on or off for the whole family. */
export function ModulesSettingsPage({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const session = useSession();
  const isAdmin = session.data?.signedIn === true && session.data.member.isAdmin;
  return isAdmin ? <ModuleSwitches surfaces={surfaces} /> : <NotAvailable />;
}

function ModuleSwitches({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const { t } = useTranslation();
  const modules = useModules();
  const switchModule = useSwitchModule();

  function nameOf(module: ModuleEntry): string {
    const surface = surfaces.find((candidate) => candidate.key === module.key);
    return surface === undefined ? module.key : t(surface.navLabelKey);
  }

  const error = switchModule.error;
  const errorType = problemTypeOf(error);
  const switchError =
    error === null
      ? undefined
      : errorType === problemTypes.forbidden
        ? t("settings.modules.forbidden")
        : errorType === problemTypes.recentSignInRequired
          ? t("settings.modules.confirmNeeded")
          : t(commonErrorKey(error));

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title={t("settings.modules.title")} description={t("settings.modules.intro")}>
        <SettingsSections current="modules" />
      </PageHeader>
      {modules.isError ? <Alert tone="danger">{t("settings.modules.loadFailed")}</Alert> : null}
      {modules.isSuccess && modules.data.modules.length === 0 ? (
        <p className="m-0 type-body text-fg-2">{t("settings.modules.empty")}</p>
      ) : null}
      {modules.isSuccess && modules.data.modules.length > 0 ? (
        <Card padding="none">
          <ul aria-label={t("settings.modules.title")} className="m-0 flex list-none flex-col p-0">
            {modules.data.modules.map((module) => (
              <li
                key={module.key}
                className="flex min-h-row min-w-0 items-center border-b border-solid border-border px-4 py-1 last:border-b-0"
              >
                {/* The name alone names the switch; On/Off is its description, shown under the name. */}
                <Switch
                  label={<span className="break-words">{nameOf(module)}</span>}
                  description={t(module.on ? "settings.modules.on" : "settings.modules.off")}
                  checked={module.on}
                  disabled={switchModule.isPending}
                  onChange={(on) => {
                    switchModule.mutate({ key: module.key, on });
                  }}
                  className="min-w-0"
                />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {switchError === undefined ? null : <Alert tone="danger">{switchError}</Alert>}
    </div>
  );
}
