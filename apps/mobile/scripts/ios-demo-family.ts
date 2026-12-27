/**
 * What the family of ios-family-server.ts has in every module, so that each screen of the app has something to show,
 * modelled on the web screenshots' family (scripts/screenshots/demo-family.ts).
 */
import type {
  CreateCalendarEvent,
  CreateReward,
  CreateTask,
  NewDocument,
  NewNote,
} from "@nothomealone/contracts";
import { listAt, type Member, pdfWith, textAt } from "./ios-family-api.ts";

const TIME_ZONE = "Europe/Warsaw";
const PARTY = "Jan's birthday";

export interface DemoFamily {
  /** Tomek. */
  readonly admin: Member;
  /** Anna. */
  readonly phoneMember: Member;
  /** Jan. */
  readonly child: Member;
}

/** Fills the modules, after the first shopping list and document, which stay the first ones. */
export async function fillModules(family: DemoFamily): Promise<void> {
  await makePartyList(family);
  await makeEvents(family);
  await makeTasks(family);
  await makeRewards(family);
  await makeNotes(family);
  await makeConversations(family);
  await makeSecondDocument(family);
}

async function makePartyList({ phoneMember }: DemoFamily): Promise<void> {
  const { session } = phoneMember;
  const listId = textAt(await session.call("POST", "/shopping-list/lists", { name: PARTY }), "id");
  const add = async (name: string): Promise<string> =>
    textAt(await session.call("POST", `/shopping-list/lists/${listId}/items`, { name }), "id");
  for (const name of ["Balloons", "Candles", "Juice"]) await add(name);
  await session.call("PUT", `/shopping-list/items/${await add("Paper plates")}/bought`);
}

/** Today on the family's wall clock and the days around it: a task is due by it. */
function familyDay(offset: number): string {
  return dayIn(TIME_ZONE, offset);
}

/** Today on the phone's clock and the days around it: the calendar opens on it. A Simulator has its Mac's time zone. */
function phoneDay(offset: number): string {
  return dayIn(undefined, offset);
}

/** `YYYY-MM-DD`, in this computer's time zone when none is given. */
function dayIn(timeZone: string | undefined, offset: number): string {
  // en-CA writes a date as `YYYY-MM-DD`.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
  // Counted from noon UTC, so that a change of the clocks moves no day.
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

function timed(
  offset: number,
  from: string,
  to: string,
): Pick<CreateCalendarEvent, "allDay" | "timeZone" | "start" | "end"> {
  return {
    allDay: false,
    timeZone: TIME_ZONE,
    start: `${phoneDay(offset)}T${from}`,
    end: `${phoneDay(offset)}T${to}`,
  };
}

async function makeEvents({ admin, phoneMember, child }: DemoFamily): Promise<void> {
  const practiceDay = -2;
  const events: readonly CreateCalendarEvent[] = [
    {
      title: "Swimming lesson",
      category: "sport",
      participants: [child.id],
      ...timed(0, "16:00", "17:00"),
    },
    { title: "Dinner with Grandma", category: "event", ...timed(0, "18:30", "20:00") },
    {
      title: "Electricity bill",
      category: "bill",
      allDay: true,
      start: phoneDay(3),
      end: phoneDay(3),
    },
    {
      title: "Football practice",
      category: "sport",
      participants: [child.id, admin.id],
      ...timed(practiceDay, "17:00", "18:30"),
      repeat: {
        unit: "week",
        interval: 1,
        // ISO numbers, Sunday being 7.
        weekdays: [new Date(phoneDay(practiceDay)).getUTCDay() || 7],
        ends: { kind: "never" },
      },
    },
  ];
  for (const event of events) await phoneMember.session.call("POST", "/calendar/events", event);
}

async function makeTasks({ admin, phoneMember, child }: DemoFamily): Promise<void> {
  const tasks: readonly (readonly [Member, CreateTask])[] = [
    [
      phoneMember,
      {
        title: "Take out the rubbish",
        assigneeId: child.id,
        dueDate: familyDay(0),
        points: 5,
        category: "cleaning",
      },
    ],
    [
      admin,
      {
        title: "Book the car service",
        assigneeId: phoneMember.id,
        dueDate: familyDay(0),
        priority: "high",
      },
    ],
    [
      admin,
      {
        title: "Tidy your room",
        assigneeId: child.id,
        dueDate: familyDay(1),
        points: 10,
        checklist: [{ text: "Make the bed" }, { text: "Put the toys away" }, { text: "Vacuum" }],
      },
    ],
    [
      admin,
      {
        title: "Buy a present for Grandma",
        dueDate: familyDay(5),
        checklist: [{ text: "Ask Grandpa for ideas" }, { text: "Wrap it" }],
      },
    ],
  ];
  for (const [author, task] of tasks) await author.session.call("POST", "/tasks", task);
}

/** Only a Parent makes a reward. */
async function makeRewards({ admin }: DemoFamily): Promise<void> {
  const rewards: readonly CreateReward[] = [
    { name: "Cinema trip", cost: 50 },
    { name: "Extra screen time", cost: 15 },
  ];
  for (const reward of rewards) await admin.session.call("POST", "/rewards", reward);
}

/** Anna's notes, both shared with the family; a new note is private. */
async function makeNotes({ phoneMember }: DemoFamily): Promise<void> {
  const { session } = phoneMember;
  const add = async (note: NewNote): Promise<string> => {
    const noteId = textAt(await session.call("POST", "/notes/notes", note), "id");
    await session.call("PUT", `/notes/notes/${noteId}/shared`);
    return noteId;
  };
  const wifi = await add({
    title: "Wi-Fi for guests",
    text: "Network: Nowakowie-Guest\nPassword: pierogi-2024\n\nThe router is in the hall.",
  });
  await add({
    title: "Holiday packing",
    text: "For the week at the seaside.",
    checklist: [{ text: "Passports" }, { text: "Sun cream" }, { text: "Beach towels" }],
  });
  await session.call("PUT", `/notes/notes/${wifi}/pin`);
}

async function post(from: Member, conversationId: string, text: string): Promise<void> {
  await from.session.call("POST", `/chat/conversations/${conversationId}/messages`, { text });
}

/** General's talk, which ends with Jan asking Anna, and a room for the party. */
async function makeConversations({ admin, phoneMember, child }: DemoFamily): Promise<void> {
  const conversations = await phoneMember.session.call("GET", "/chat/conversations");
  const general = textAt(listAt(conversations, "conversations")[0], "id");
  const party = textAt(
    await phoneMember.session.call("POST", "/chat/rooms", { name: PARTY }),
    "id",
  );
  await post(phoneMember, party, "Cake from the bakery or homemade this year?");
  await post(admin, party, "Homemade, I'll bake it on Friday");
  await post(child, party, "Can the cake have sprinkles?");

  await post(admin, general, "Who's picking Jan up from swimming today?");
  await post(phoneMember, general, "Me, after 17:00");
  await post(child, general, `<@${phoneMember.id}> can Kuba come over after school?`);
}

/** Anna's second document; documents have categories, not folders. */
async function makeSecondDocument({ phoneMember }: DemoFamily): Promise<void> {
  const title = "Vaccination card";
  const { session } = phoneMember;
  const document: NewDocument = {
    title,
    category: "health",
    fileIds: [await session.upload("vaccinations.pdf", "application/pdf", pdfWith(title))],
  };
  await session.call("POST", "/documents", document);
}
