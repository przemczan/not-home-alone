import { randomUUID } from "node:crypto";
import {
  addedMemberSchema,
  chatMessageSchema,
  totpEnrolmentSchema,
  type CreateCalendarEvent,
  type CreateTask,
} from "@nothomealone/contracts";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { generalId, makeRoom } from "../../e2e/support/chat.ts";
import { memberIdByUsername, newDevice } from "../../e2e/support/family.ts";
import { apiHeaders, printSetupLink } from "../../e2e/support/instance.ts";
import { addItem, makeList, tickItem, type ItemFields } from "../../e2e/support/shopping-list.ts";
import { nextTotpCode } from "../../e2e/support/totp.ts";

/**
 * The family the screenshots show, the same Nowakowie as the mobile app's screenshot tests
 * (apps/mobile/shared/src/jvmTest): Tomek sets the instance up as its admin, and Anna, the other
 * Parent, is the one whose screens are taken, as an admin's would show the admin's alerts too.
 */
export const FAMILY_NAME = "Nowakowie";
export const TIME_ZONE = "Europe/Warsaw";

export interface DemoMember {
  readonly page: Page;
  readonly id: string;
}

export interface DemoFamily {
  readonly anna: DemoMember;
  readonly tomek: DemoMember;
  readonly ola: DemoMember;
  readonly jan: DemoMember;
  /** The Weekly shop list's id. */
  readonly weeklyShopId: string;
  /** General's id. */
  readonly generalId: string;
}

/** Sets the instance up with the family and fills every module with what a family would have. */
export async function makeDemoFamily(browser: Browser): Promise<DemoFamily> {
  const tomekContext = await setUpFirstAdmin(browser);
  const annaContext = await addMember(browser, tomekContext, "anna", "Anna", "parent");
  const olaContext = await addMember(browser, tomekContext, "ola", "Ola", "child");
  const janContext = await addMember(browser, tomekContext, "jan", "Jan", "child");

  const tomekPage = await tomekContext.newPage();
  const member = async (context: BrowserContext, username: string): Promise<DemoMember> => ({
    page: context === tomekContext ? tomekPage : await context.newPage(),
    id: await memberIdByUsername(tomekPage, username),
  });
  const anna = await member(annaContext, "anna");
  const tomek = await member(tomekContext, "tomek");
  const ola = await member(olaContext, "ola");
  const jan = await member(janContext, "jan");

  const weeklyShopId = await makeShoppingLists(anna.page, tomek.page);
  await makeEvents(anna.page, { ola, jan, tomek });
  await makeTasks(anna, tomek.page, { ola, jan, tomek });
  const general = await makeConversations({ anna, tomek, ola, jan });
  return { anna, tomek, ola, jan, weeklyShopId, generalId: general };
}

/** Makes the instance's first admin, Tomek, and the family, as set-up does; answers his device. */
async function setUpFirstAdmin(browser: Browser): Promise<BrowserContext> {
  const token = new URL(printSetupLink()).hash.slice(1);
  const context = await newDevice(browser);
  const started = await context.request.post("/api/v1/setup/second-factor/start", {
    headers: apiHeaders,
    data: { token },
  });
  expect(started.status(), "starting the admin's authenticator app").toBe(200);
  const enrolment = totpEnrolmentSchema.parse(await started.json());
  const { code } = await nextTotpCode(enrolment.setupKey, null);
  const checked = await context.request.post("/api/v1/setup/second-factor/check", {
    headers: apiHeaders,
    data: { token, enrolmentToken: enrolment.enrolmentToken, code },
  });
  expect(checked.status(), "checking the admin's authenticator app").toBe(200);
  const { enrolmentToken } = totpEnrolmentSchema
    .pick({ enrolmentToken: true })
    .parse(await checked.json());
  const setUp = await context.request.post("/api/v1/setup", {
    headers: apiHeaders,
    data: {
      token,
      username: "tomek",
      displayName: "Tomek",
      password: password(),
      familyName: FAMILY_NAME,
      timeZone: TIME_ZONE,
      secondFactor: { enrolmentToken, code },
    },
  });
  expect(setUp.status(), "setting the instance up").toBe(200);
  return context;
}

/** A member the admin adds, who sets a password with their set-up link; answers their device. */
async function addMember(
  browser: Browser,
  admin: BrowserContext,
  username: string,
  displayName: string,
  role: "parent" | "child",
): Promise<BrowserContext> {
  const added = await admin.request.post("/api/v1/members", {
    headers: apiHeaders,
    data: { username, displayName, role },
  });
  expect(added.status(), `adding ${displayName}`).toBe(201);
  const { setupLink } = addedMemberSchema.parse(await added.json());
  const context = await newDevice(browser);
  const setUp = await context.request.post("/api/v1/setup", {
    headers: apiHeaders,
    data: { token: new URL(setupLink.url).hash.slice(1), password: password() },
  });
  expect(setUp.status(), `setting ${displayName}'s password`).toBe(200);
  return context;
}

function password(): string {
  return `demo ${randomUUID()}`;
}

/** Today on the family's wall clock, `YYYY-MM-DD`, and the days around it. */
function familyDay(offset: number): string {
  const day = new Date(Date.now() + offset * 24 * 60 * 60 * 1000);
  // en-CA writes a date as `YYYY-MM-DD`.
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(day);
}

/** The lists, Weekly shop first, its items added by Anna and Tomek; answers Weekly shop's id. */
async function makeShoppingLists(anna: Page, tomek: Page): Promise<string> {
  const weeklyShop = await makeList(anna, "Weekly shop");
  const items: readonly (readonly [Page, string, ItemFields])[] = [
    [anna, "Tomatoes", { quantity: 1, unit: "kg", category: "produce" }],
    [anna, "Bananas", { quantity: 6, unit: "pieces", category: "produce" }],
    [tomek, "Milk", { quantity: 2, unit: "l", category: "dairy", note: "the 3.2% one" }],
    [anna, "Eggs", { quantity: 10, unit: "pieces", category: "dairy", note: "free range" }],
    [tomek, "Bread", { category: "bakery", note: "sourdough" }],
    [anna, "Pasta", { quantity: 2, unit: "pack", category: "pantry" }],
    [anna, "Coffee beans", { quantity: 1, unit: "pack", category: "beverages" }],
    [tomek, "Batteries", { quantity: 4, unit: "pieces", category: "household", note: "AA" }],
  ];
  for (const [page, name, fields] of items) await addItem(page, weeklyShop, name, fields);
  for (const [name, fields] of [
    ["Apples", { quantity: 1.5, unit: "kg", category: "produce" }],
    ["Yoghurt", { quantity: 4, category: "dairy" }],
  ] as const) {
    await tickItem(tomek, await addItem(anna, weeklyShop, name, fields));
  }

  const party = await makeList(anna, "Jan's birthday");
  for (const name of ["Balloons", "Candles", "Juice"]) await addItem(anna, party, name);
  const hardware = await makeList(tomek, "Hardware store");
  for (const name of ["Light bulbs", "Wood glue"]) await addItem(tomek, hardware, name);
  return weeklyShop;
}

interface Others {
  readonly ola: DemoMember;
  readonly jan: DemoMember;
  readonly tomek: DemoMember;
}

/** A timed event's fields, on a day around today, from and to `HH:MM` on the family's clock. */
function timed(
  offset: number,
  from: string,
  to: string,
): Pick<CreateCalendarEvent, "allDay" | "timeZone" | "start" | "end"> {
  return {
    allDay: false,
    timeZone: TIME_ZONE,
    start: `${familyDay(offset)}T${from}`,
    end: `${familyDay(offset)}T${to}`,
  };
}

/** An all-day event's fields, on a day around today. */
function allDay(offset: number): Pick<CreateCalendarEvent, "allDay" | "start" | "end"> {
  return { allDay: true, start: familyDay(offset), end: familyDay(offset) };
}

/** This month's events, around today, as Anna. */
async function makeEvents(anna: Page, { ola, jan, tomek }: Others): Promise<void> {
  const events: readonly CreateCalendarEvent[] = [
    {
      title: "Swimming lesson",
      category: "sport",
      participants: [ola.id],
      ...timed(0, "16:00", "17:00"),
    },
    { title: "Dinner with Grandma", category: "event", ...timed(0, "18:30", "20:00") },
    {
      title: "Parents' evening",
      category: "meeting",
      participants: [tomek.id],
      ...timed(1, "17:30", "18:30"),
    },
    {
      title: "Jan at the dentist",
      category: "appointment",
      participants: [jan.id],
      ...timed(2, "09:00", "09:30"),
    },
    { title: "Electricity bill", category: "bill", ...allDay(3) },
    {
      title: "Football practice",
      category: "sport",
      participants: [jan.id],
      ...timed(-2, "17:00", "18:30"),
    },
    { title: "School trip", category: "event", participants: [ola.id], ...allDay(5) },
    { title: "Cinema night", category: "event", ...timed(-5, "19:00", "21:00") },
    { title: "Jan's birthday party", category: "birthday", ...timed(8, "15:00", "18:00") },
  ];
  for (const event of events) {
    const made = await anna.request.post("/api/v1/calendar/events", {
      headers: apiHeaders,
      data: event,
    });
    expect(made.status(), `making the event ${event.title}`).toBe(201);
  }
}

/** The family's tasks, given by Anna and Tomek, a few with points. */
async function makeTasks(anna: DemoMember, tomek: Page, { ola, jan }: Others): Promise<void> {
  const tasks: readonly (readonly [Page, CreateTask])[] = [
    [
      anna.page,
      {
        title: "Take out the rubbish",
        assigneeId: jan.id,
        dueDate: familyDay(0),
        points: 5,
        category: "cleaning",
      },
    ],
    [
      anna.page,
      { title: "Water the plants", assigneeId: ola.id, dueDate: familyDay(0), points: 3 },
    ],
    [
      tomek,
      {
        title: "Tidy your room",
        assigneeId: jan.id,
        dueDate: familyDay(1),
        points: 10,
        checklist: [{ text: "Make the bed" }, { text: "Put the toys away" }, { text: "Vacuum" }],
      },
    ],
    [
      anna.page,
      {
        title: "Book the car service",
        assigneeId: anna.id,
        dueDate: familyDay(0),
        priority: "high",
      },
    ],
    [tomek, { title: "Buy a present for Grandma", dueDate: familyDay(5) }],
    [anna.page, { title: "Practise the piano", assigneeId: ola.id, points: 5 }],
  ];
  for (const [page, task] of tasks) {
    const made = await page.request.post("/api/v1/tasks", { headers: apiHeaders, data: task });
    expect(made.status(), "making a task").toBe(201);
  }
}

/** General's talk and a room for the party, each message by its member; answers General's id. */
async function makeConversations({
  anna,
  tomek,
  ola,
  jan,
}: Others & { readonly anna: DemoMember }): Promise<string> {
  const general = await generalId(anna.page);
  const post = async (from: DemoMember, conversation: string, text: string, replyToId?: string) => {
    const posted = await from.page.request.post(
      `/api/v1/chat/conversations/${conversation}/messages`,
      { headers: apiHeaders, data: { text, ...(replyToId === undefined ? {} : { replyToId }) } },
    );
    expect(posted.status(), "posting a message").toBe(201);
    return chatMessageSchema.parse(await posted.json()).id;
  };
  await post(tomek, general, "The shopping list for the weekend is up, add what's missing");
  await post(ola, general, "Can we have pancakes on Saturday?");
  const question = await post(tomek, general, "Who's picking Ola up from swimming today?");
  await post(anna, general, "Me, after 16:00", question);
  await post(jan, general, `<@${anna.id}> can Kuba come over after school?`);
  await post(anna, general, "Yes, if your room is tidy by then");

  const party = await makeRoom(anna.page, "Jan's birthday");
  await post(anna, party, "Cake from the bakery or homemade this year?");
  await post(tomek, party, "Homemade, I'll bake it on Friday");
  await post(ola, party, "Can the cake have sprinkles?");
  return general;
}
