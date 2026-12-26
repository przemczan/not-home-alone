import { assistantModules, type AssistantModule } from "@nothomealone/contracts";
import { Checkbox, cn } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import type { AssistantReach } from "../../api/assistants.ts";
import { ChoiceList, choiceClasses } from "../choice-list.tsx";
import type { ModuleName } from "./connection-words.ts";

/** The modules whose text is the family's most private, or most often a stranger's. */
const offUntilTicked: ReadonlySet<AssistantModule> = new Set(["chat", "documents", "location"]);

/** What a new assistant starts with: the everyday modules on offer, without outside calendars. */
export function startingReach(offered: readonly AssistantModule[]): AssistantReach {
  return {
    modules: offered.filter((module) => !offUntilTicked.has(module)),
    outsideCalendars: false,
  };
}

interface AssistantReachFieldsProps {
  readonly offered: readonly AssistantModule[];
  /** Modules ticked before that may be off offer since: they stay in the list, to untick. */
  readonly tickedBefore?: readonly AssistantModule[];
  readonly reach: AssistantReach;
  readonly moduleName: ModuleName;
  readonly onChange: (reach: AssistantReach) => void;
}

/** The modules a member ticks for an assistant, when connecting it and in Account › Assistants. */
export function AssistantReachFields({
  offered,
  tickedBefore = [],
  reach,
  moduleName,
  onChange,
}: AssistantReachFieldsProps) {
  const { t } = useTranslation("accounts");
  const shown = assistantModules.filter(
    (module) => offered.includes(module) || tickedBefore.includes(module),
  );
  const everyday = shown.filter((module) => !offUntilTicked.has(module));
  const later = shown.filter((module) => offUntilTicked.has(module));
  const calendarTicked = reach.modules.includes("calendar");

  function field(module: AssistantModule) {
    return (
      <Checkbox
        key={module}
        className={choiceClasses}
        label={moduleName(module)}
        description={
          offered.includes(module) ? t(`assistants.modules.${module}`) : t("assistants.notOnOffer")
        }
        checked={reach.modules.includes(module)}
        onChange={(ticked) => {
          onChange({
            ...reach,
            modules: shown.filter((other) =>
              other === module ? ticked : reach.modules.includes(other),
            ),
          });
        }}
      />
    );
  }

  return (
    <>
      {everyday.length === 0 ? null : (
        <ChoiceList label={t("assistants.mayUse")}>
          {everyday.flatMap((module) =>
            module === "calendar"
              ? [
                  field(module),
                  <Checkbox
                    key="outside-calendars"
                    className={cn(choiceClasses, "pl-11")}
                    label={t("assistants.outsideCalendars")}
                    description={t("assistants.outsideCalendarsHint")}
                    checked={calendarTicked && reach.outsideCalendars}
                    disabled={!calendarTicked}
                    onChange={(outsideCalendars) => {
                      onChange({ ...reach, outsideCalendars });
                    }}
                  />,
                ]
              : [field(module)],
          )}
        </ChoiceList>
      )}
      {later.length === 0 ? null : (
        <ChoiceList label={t("assistants.offUntilTicked")}>{later.map(field)}</ChoiceList>
      )}
    </>
  );
}
