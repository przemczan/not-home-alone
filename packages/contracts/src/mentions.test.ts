import { describe, expect, it } from "vitest";
import {
  commentBodySchema,
  mentionedMemberIds,
  mentionToken,
  parseCommentBody,
  serializeCommentBody,
  type CommentSegment,
} from "./mentions.ts";

const ADA = "0b6f3c1e-9d2a-4c55-8a51-6a9f0f1c2d3e";
const BEN = "7e2d9a40-1b3c-4f6d-9e8f-0a1b2c3d4e5f";

describe("mentionToken", () => {
  it("wraps the member's id", () => {
    expect(mentionToken(ADA)).toBe(`<@${ADA}>`);
  });
});

describe("parseCommentBody", () => {
  it("gives text alone as one segment", () => {
    expect(parseCommentBody("Buy milk\nand bread")).toEqual([
      { kind: "text", text: "Buy milk\nand bread" },
    ]);
  });

  it("splits text and mentions in order", () => {
    expect(parseCommentBody(`Hi ${mentionToken(ADA)} and ${mentionToken(BEN)}!`)).toEqual([
      { kind: "text", text: "Hi " },
      { kind: "mention", memberId: ADA },
      { kind: "text", text: " and " },
      { kind: "mention", memberId: BEN },
      { kind: "text", text: "!" },
    ]);
  });

  it("gives neighbouring mentions with no text between them", () => {
    expect(parseCommentBody(`${mentionToken(ADA)}${mentionToken(BEN)}`)).toEqual([
      { kind: "mention", memberId: ADA },
      { kind: "mention", memberId: BEN },
    ]);
  });

  it("keeps a token without a well-formed id as text", () => {
    expect(parseCommentBody("Look <@someone> and <@>")).toEqual([
      { kind: "text", text: "Look <@someone> and <@>" },
    ]);
  });

  it("gives an empty body as no segments", () => {
    expect(parseCommentBody("")).toEqual([]);
  });

  it("parses the same body twice alike", () => {
    const body = `${mentionToken(ADA)} hello`;
    expect(parseCommentBody(body)).toEqual(parseCommentBody(body));
  });
});

describe("serializeCommentBody", () => {
  it("joins segments, each mention as its token", () => {
    const segments: CommentSegment[] = [
      { kind: "text", text: "Ask " },
      { kind: "mention", memberId: BEN },
      { kind: "text", text: " please" },
    ];
    expect(serializeCommentBody(segments)).toBe(`Ask ${mentionToken(BEN)} please`);
  });

  it("is undone by parsing", () => {
    const body = `${mentionToken(ADA)}, call ${mentionToken(BEN)}\nthanks`;
    expect(serializeCommentBody(parseCommentBody(body))).toBe(body);
  });
});

describe("mentionedMemberIds", () => {
  it("gives each mentioned member once, in the order first mentioned", () => {
    const body = `${mentionToken(BEN)} ${mentionToken(ADA)} ${mentionToken(BEN)}`;
    expect(mentionedMemberIds(body)).toEqual([BEN, ADA]);
  });

  it("reads an id in capitals as the same member", () => {
    expect(mentionedMemberIds(`<@${ADA.toUpperCase()}> <@${ADA}>`)).toEqual([ADA]);
  });

  it("gives none for a body without mentions", () => {
    expect(mentionedMemberIds("Nothing here")).toEqual([]);
  });
});

describe("commentBodySchema", () => {
  it("trims the body", () => {
    expect(commentBodySchema.parse("  hello \n")).toBe("hello");
  });

  it("refuses a body empty once trimmed", () => {
    expect(commentBodySchema.safeParse(" \n ").success).toBe(false);
  });

  it("takes 2000 characters and refuses 2001", () => {
    expect(commentBodySchema.safeParse("a".repeat(2000)).success).toBe(true);
    expect(commentBodySchema.safeParse("a".repeat(2001)).success).toBe(false);
  });
});
