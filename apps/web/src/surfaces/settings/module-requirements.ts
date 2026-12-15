import type { ModuleEntry } from "@nothomealone/contracts";

type Requirements = Pick<ModuleEntry, "key" | "on" | "requires">;

/** The modules a module requires that are off, which keep its switch from going on (0016). */
export function requiredOff<Module extends Requirements>(
  module: Module,
  modules: readonly Module[],
): Module[] {
  return modules.filter((other) => !other.on && module.requires.includes(other.key));
}

/**
 * The modules on that go off with a module switched off: those requiring it, and those requiring
 * them in turn, in the modules' own order (modules 0016).
 */
export function goingOffWith<Module extends Requirements>(
  key: string,
  modules: readonly Module[],
): Module[] {
  const off = new Set([key]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const module of modules) {
      if (module.on && !off.has(module.key) && module.requires.some((each) => off.has(each))) {
        off.add(module.key);
        grew = true;
      }
    }
  }
  return modules.filter((module) => module.key !== key && off.has(module.key));
}
