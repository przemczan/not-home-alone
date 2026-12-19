import { problemTypes, type ModuleEntry } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Dialog,
  EmptyState,
  Section,
  Switch,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";
import { useModules, useSwitchModule } from "../../api/modules.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { goingOffWith, requiredOff } from "./module-requirements.ts";
import { SettingsLayout } from "./settings-layout.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";

/** Settings › Modules: an admin switches each module on or off for the whole family. */
export function ModulesSettingsPage() {
  return (
    <AdminGate>
      <ModulesSettings />
    </AdminGate>
  );
}

function ModulesSettings() {
  const { t } = useTranslation();
  const modules = useModules();
  return (
    <SettingsLayout current="modules" intro={t("settings.modules.intro")}>
      {modules.isSuccess ? (
        <ModuleSwitches modules={modules.data.modules} />
      ) : (
        <SettingsLoadState
          title={t("settings.modules.title")}
          query={modules}
          loadFailed={t("settings.modules.loadFailed")}
          rows={4}
        />
      )}
    </SettingsLayout>
  );
}

/** Names modules as the language lists them, "Tasks and Rewards", by their own `name` text. */
function useModuleNames(): (modules: readonly Pick<ModuleEntry, "key">[]) => string {
  const { t, i18n } = useTranslation();
  const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
  // A module with no texts of its own yet is named by its key.
  return (modules) =>
    list.format(modules.map((module) => t(`${module.key}:name`, { defaultValue: module.key })));
}

/** A module about to go off, with those going off with it. */
interface SwitchingOff {
  readonly module: ModuleEntry;
  readonly withIt: readonly ModuleEntry[];
}

/**
 * One row per module with its switch. A module whose required module is off can't go on and says
 * what it needs; switching off a module others need asks first, naming every one going off with it
 * (modules 0016).
 */
function ModuleSwitches({ modules }: { readonly modules: readonly ModuleEntry[] }) {
  const { t } = useTranslation();
  const namesOf = useModuleNames();
  const switchModule = useSwitchModule();
  const [switchingOff, setSwitchingOff] = useState<SwitchingOff | undefined>(undefined);

  function flip(module: ModuleEntry, on: boolean) {
    const withIt = on ? [] : goingOffWith(module.key, modules);
    if (withIt.length > 0) {
      switchModule.reset();
      setSwitchingOff({ module, withIt });
      return;
    }
    switchModule.mutate({ key: module.key, on });
  }

  function closeDialog() {
    switchModule.reset();
    setSwitchingOff(undefined);
  }

  const switchError = switchErrorText(switchModule.error, t, namesOf);

  return (
    <Section title={t("settings.modules.title")}>
      {modules.length === 0 ? (
        <Card padding="none">
          <EmptyState icon="layout-dashboard" title={t("settings.modules.empty")} compact />
        </Card>
      ) : (
        <Card padding="none">
          <ul aria-label={t("settings.modules.title")} className="m-0 flex list-none flex-col p-0">
            {modules.map((module) => {
              const needed = requiredOff(module, modules);
              return (
                <li
                  key={module.key}
                  className="flex min-h-row min-w-0 items-center border-b border-solid border-border px-4 py-1 last:border-b-0"
                >
                  {/* The name alone names the switch; what it needs, or On/Off, is its description. */}
                  <Switch
                    label={<span className="break-words">{namesOf([module])}</span>}
                    description={
                      needed.length > 0
                        ? t("settings.modules.needs", {
                            modules: namesOf(needed),
                            count: needed.length,
                          })
                        : t(module.on ? "settings.modules.on" : "settings.modules.off")
                    }
                    checked={module.on}
                    disabled={needed.length > 0 || switchModule.isPending}
                    onChange={(on) => {
                      flip(module, on);
                    }}
                    className="min-w-0"
                  />
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {switchError === undefined || switchingOff !== undefined ? null : (
        <Alert tone="danger">{switchError}</Alert>
      )}
      <Dialog
        open={switchingOff !== undefined}
        title={t("settings.modules.cascade.title", {
          module: switchingOff === undefined ? "" : namesOf([switchingOff.module]),
        })}
        description={
          switchingOff === undefined
            ? undefined
            : t("settings.modules.cascade.body", {
                module: namesOf([switchingOff.module]),
                modules: namesOf(switchingOff.withIt),
                count: switchingOff.withIt.length,
              })
        }
        closeLabel={t("settings.modules.cascade.close")}
        onClose={closeDialog}
        actions={
          <>
            <Button variant="secondary" onClick={closeDialog}>
              {t("settings.modules.cascade.cancel")}
            </Button>
            <Button
              loading={switchModule.isPending}
              onClick={() => {
                if (switchingOff === undefined) return;
                switchModule.mutate(
                  { key: switchingOff.module.key, on: false },
                  { onSuccess: closeDialog },
                );
              }}
            >
              {t("settings.modules.cascade.confirm")}
            </Button>
          </>
        }
      >
        {switchError === undefined ? null : <Alert tone="danger">{switchError}</Alert>}
      </Dialog>
    </Section>
  );
}

/** Why a switch didn't work: only an admin may, a password to confirm, modules to switch on first. */
function switchErrorText(
  error: Error | null,
  t: TFunction,
  namesOf: (modules: readonly Pick<ModuleEntry, "key">[]) => string,
): string | undefined {
  if (error === null) return undefined;
  const type = problemTypeOf(error);
  if (type === problemTypes.forbidden) return t("settings.modules.forbidden");
  if (type === problemTypes.recentSignInRequired) return t("settings.modules.confirmNeeded");
  const keys = error instanceof ApiProblem ? (error.problem.reasons ?? []) : [];
  if (type === problemTypes.moduleRequiresModule && keys.length > 0) {
    return t("settings.modules.requiresOff", {
      modules: namesOf(keys.map((key) => ({ key }))),
      count: keys.length,
    });
  }
  return t(commonErrorKey(error));
}
