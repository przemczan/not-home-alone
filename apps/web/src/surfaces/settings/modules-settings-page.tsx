import { problemTypes, type ModuleEntry } from "@nothomealone/contracts";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useModules, useSwitchModule } from "../../api/modules.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { NotAvailable } from "../../shell/module-gate.tsx";
import type { WebSurface } from "../../shell/surfaces.ts";

/** Settings › Modules: an admin switches each module on or off for the whole family. */
export function ModulesSettingsPage({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const session = useSession();
  const isAdmin = session.data?.signedIn === true && session.data.member.isAdmin;
  return isAdmin ? <ModuleSwitches surfaces={surfaces} /> : <NotAvailable />;
}

function ModuleSwitches({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const { t } = useTranslation();
  const headingId = useId();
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
    <>
      <h1 id={headingId}>{t("settings.modules.title")}</h1>
      <p>{t("settings.modules.intro")}</p>
      {modules.isError ? <p role="alert">{t("settings.modules.loadFailed")}</p> : null}
      {modules.isSuccess && modules.data.modules.length === 0 ? (
        <p>{t("settings.modules.empty")}</p>
      ) : null}
      {modules.isSuccess && modules.data.modules.length > 0 ? (
        <ul aria-labelledby={headingId} className="flex list-none flex-col gap-3 p-0">
          {modules.data.modules.map((module) => (
            <li key={module.key}>
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  checked={module.on}
                  disabled={switchModule.isPending}
                  onChange={(event) => {
                    switchModule.mutate({ key: module.key, on: event.target.checked });
                  }}
                />{" "}
                {nameOf(module)}
              </label>{" "}
              <span>{t(module.on ? "settings.modules.on" : "settings.modules.off")}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {switchError === undefined ? null : <p role="alert">{switchError}</p>}
    </>
  );
}
