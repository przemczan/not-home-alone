import {
  locationReminderRoutes,
  problemTypes,
  type AddReminder,
  type ChangeReminder,
  type Reminder as ReminderBody,
  type ReminderNotWorking,
  type ResolvedLink,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import type { OwnLocationForReminders } from "../../application/own-location-for-reminders.ts";
import type { ReminderOwner, ReminderView } from "../../application/reminder-views.ts";
import type { OwnReminders, ReminderChange, ReminderChoice } from "../../application/reminders.ts";
import type { SendingPhone } from "../../application/sending-phone.ts";
import type { NotWorking } from "../../domain/reminder-working.ts";
import type { PlatformLinkedItems } from "../links/platform-linked-items.ts";
import { actorOf, sessionIdOf } from "./callers.ts";
import { answeringProblems } from "./problems.ts";

/** The services of the reminder routes (docs/location/reminders.md). */
export interface ReminderServices {
  readonly ownReminders: OwnReminders;
  readonly ownLocation: OwnLocationForReminders;
  readonly sendingPhone: SendingPhone;
  readonly linkedItems: PlatformLinkedItems;
}

/** The caller's own reminders at a place, and the switch and phone they need. */
export function reminderRouteHandlers(services: ReminderServices): ModuleRoute[] {
  const { ownReminders, ownLocation, sendingPhone, linkedItems } = services;
  /** A linked item is looked up on every read, as its owner sees it then. */
  const bodyFor = (owner: ReminderOwner, view: ReminderView): ReminderBody => {
    const { link } = view.reminder;
    return reminderBody(view, link === null ? null : linkedItems.resolve(owner, link));
  };
  return [
    moduleRoute(locationReminderRoutes.listLocationReminders, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          reminders: ownReminders
            .list(ownerOf(context))
            .map((view) => bodyFor(ownerOf(context), view)),
          ownLocation: ownLocation.read(actorOf(context)),
        },
      })),
    ),
    moduleRoute(locationReminderRoutes.addLocationReminder, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: bodyFor(ownerOf(context), ownReminders.add(ownerOf(context), choiceOf(body))),
      })),
    ),
    moduleRoute(locationReminderRoutes.changeLocationReminder, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: bodyFor(
          ownerOf(context),
          ownReminders.change(ownerOf(context), params.reminderId, changesOf(body)),
        ),
      })),
    ),
    moduleRoute(locationReminderRoutes.deleteLocationReminder, async ({ params }, context) =>
      answeringProblems(() => {
        ownReminders.delete(ownerOf(context), params.reminderId);
        return { status: 204 };
      }),
    ),
    moduleRoute(locationReminderRoutes.restoreLocationReminder, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: bodyFor(ownerOf(context), ownReminders.restore(ownerOf(context), params.reminderId)),
      })),
    ),
    moduleRoute(locationReminderRoutes.setLocationReminderAgain, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: bodyFor(ownerOf(context), ownReminders.setAgain(ownerOf(context), params.reminderId)),
      })),
    ),
    moduleRoute(locationReminderRoutes.setOwnLocationForReminders, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: ownLocation.set(actorOf(context), body.on),
      })),
    ),
    moduleRoute(locationReminderRoutes.setReminderPhone, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          // Only an app too old to know connections calls this.
          sendForOwnReminders: sendingPhone.report(actorOf(context), sessionIdOf(context), {
            ownReminders: body.canSend,
            connections: false,
          }).ownReminders,
        },
      })),
    ),
  ];
}

/** The caller as their reminders' owner: whether they are an admin counts for what links open. */
function ownerOf(context: RequestContext): ReminderOwner {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  return { ...actorOf(context), isAdmin: context.caller.isAdmin };
}

function choiceOf({ memberId, repeat, link, ...rest }: AddReminder): ReminderChoice {
  return { ...rest, subjectId: memberId, repeat: repeat ?? "once", link: link ?? null };
}

function changesOf({ memberId, ...rest }: ChangeReminder): ReminderChange {
  return { ...rest, subjectId: memberId };
}

function reminderBody(
  { reminder, notWorking }: ReminderView,
  link: ResolvedLink | null,
): ReminderBody {
  const { id, text, subjectId, when, place, repeat, status, setAt, lastCameAt } = reminder;
  return {
    id,
    text,
    memberId: subjectId,
    when,
    place: placeBody(place),
    repeat,
    link,
    group: status === "came" ? "came" : notWorking === null ? "set" : "not-working",
    setAt: setAt.toISOString(),
    lastCameAt: lastCameAt?.toISOString() ?? null,
    notWorking: notWorking === null ? null : notWorkingBody(notWorking),
  };
}

/** The contract takes no plain pin, so no stored reminder has it. */
function placeBody(place: ReminderChoice["place"]): ReminderBody["place"] {
  if (place.kind === "place") return place;
  if (place.icon === "pin") throw new Error("A reminder can't be for any plain pin.");
  return { kind: "any", icon: place.icon };
}

function notWorkingBody(notWorking: NotWorking): ReminderNotWorking {
  const pausedUntil = "pausedUntil" in notWorking ? notWorking.pausedUntil : null;
  return {
    reason: notWorking.reason,
    ...(pausedUntil === null ? {} : { pausedUntil: pausedUntil.toISOString() }),
  };
}
