import { LOCATION_MODULE_KEY } from "@nothomealone/contracts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import type { LocateAsk, LocatePush } from "../../ports/locate-push.ts";

/** The push's title, "Anna asked where you are", in the member's language. */
const LOCATE_TITLE_KEY = "locate.push.title";

/** One tag for every ask, so a newer one replaces the one shown, whoever asked. */
const LOCATE_TAG = `${LOCATION_MODULE_KEY}:locate`;

/** A tap opens the phone's own map. */
const LOCATION_PATH = "/location";

/** Sends "locate now" through the platform's app push port. */
export class PlatformLocatePush implements LocatePush {
  readonly #appPush: ModulePlatform["appPush"];

  constructor(appPush: ModulePlatform["appPush"]) {
    this.#appPush = appPush;
  }

  ask(request: LocateAsk): number {
    return this.#appPush.send({
      memberId: request.memberId,
      namespace: LOCATION_MODULE_KEY,
      titleKey: LOCATE_TITLE_KEY,
      params: { name: request.askerName },
      link: LOCATION_PATH,
      tag: LOCATE_TAG,
      action: "locate",
    });
  }
}
