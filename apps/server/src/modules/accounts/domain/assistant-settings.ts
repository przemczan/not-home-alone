/** Whether members may connect an assistant, and the modules it may be offered. */
export interface AssistantSettings {
  readonly allowed: boolean;
  /** The modules' keys. */
  readonly modules: readonly string[];
}

/** Every module an assistant can have actions in, in the order they are shown. */
export const assistantModules = [
  "calendar",
  "tasks",
  "shopping-list",
  "notes",
  "chat",
  "documents",
  "location",
] as const;
export type AssistantModule = (typeof assistantModules)[number];

/** Those of the keys that are assistant modules, once each and in the order they are shown. */
export function inShownOrder(moduleKeys: readonly string[]): AssistantModule[] {
  return assistantModules.filter((key) => moduleKeys.includes(key));
}

/** Until an admin changes them (docs/integrations/spec.md#settings--integrations). */
export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = {
  allowed: false,
  modules: ["calendar", "tasks", "shopping-list", "notes"],
};
