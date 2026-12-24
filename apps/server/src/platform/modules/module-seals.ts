import { SealedBox } from "../sealed-box.ts";
import type { ModuleSeal, ModuleSeals } from "./module-definition.ts";

/** Each module's seal, under a key of its own derived from the instance's secret key. */
export function moduleSeals(secretKey: Uint8Array): ModuleSeals {
  return {
    of(moduleKey): ModuleSeal {
      const box = new SealedBox(secretKey, `module/${moduleKey}`);
      return {
        seal: (text, context) => box.seal(Buffer.from(text, "utf8"), context),
        open: (sealed, context) => box.open(sealed, context)?.toString("utf8"),
      };
    },
  };
}
