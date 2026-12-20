import { describe, expect, it } from "vitest";
import {
  formatRequest,
  formatStatus,
  isRequestId,
  isVersion,
  MAX_REQUEST_BYTES,
  parseRequest,
  parseStatus,
  ProtocolError,
  type UpdateRequest,
  type UpdateStatus,
} from "./protocol.ts";

const REQUEST: UpdateRequest = {
  format: 1,
  requestId: "0b8f1c2e-4a5d-4e6f-8a9b-0c1d2e3f4a5b",
  version: "1.3.0",
};

const STATUS: UpdateStatus = {
  format: 1,
  requestId: REQUEST.requestId,
  fromVersion: "1.2.3",
  toVersion: "1.3.0",
  state: "rolled-back",
  step: "rolling-back",
  reason: "unhealthy",
  detail: "The new release didn't answer its health check",
  snapshot: "/var/lib/nothomealone/backups/pre-update/2026-12-13T10-00-00Z",
  startedAt: "2026-12-13T10:00:00.000Z",
  updatedAt: "2026-12-13T10:05:00Z",
  finishedAt: "2026-12-13T10:05:00.000Z",
};

function withField(value: object, key: string, field: unknown): string {
  return JSON.stringify({ ...value, [key]: field });
}

function without(value: object, key: string): string {
  return JSON.stringify(Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)));
}

describe("the request", () => {
  it("parses what formatRequest writes", () => {
    expect(parseRequest(formatRequest(REQUEST))).toEqual(REQUEST);
  });

  it.each(["format", "requestId", "version"])("refuses it without %s", (key) => {
    expect(() => parseRequest(without(REQUEST, key))).toThrow(ProtocolError);
  });

  it("refuses an extra key", () => {
    expect(() => parseRequest(withField(REQUEST, "path", "/etc/passwd"))).toThrow(
      "must hold exactly format, requestId, version",
    );
  });

  it.each([
    ["format", 2],
    ["format", "1"],
    ["requestId", "0B8F1C2E-4A5D-4E6F-8A9B-0C1D2E3F4A5B"],
    ["requestId", "not-a-uuid"],
    ["version", "1.3"],
    ["version", "01.3.0"],
    ["version", "1.3.0-rc.01"],
    ["version", 130],
  ])("refuses %s %j", (key, value) => {
    expect(() => parseRequest(withField(REQUEST, key, value))).toThrow(ProtocolError);
  });

  it.each(["", "not json", "[]", "null", '"text"'])("refuses %j", (text) => {
    expect(() => parseRequest(text)).toThrow(ProtocolError);
  });

  it("refuses more than its size cap, even with spaces only", () => {
    const text = `${formatRequest(REQUEST)}${" ".repeat(MAX_REQUEST_BYTES)}`;

    expect(() => parseRequest(text)).toThrow(`over ${MAX_REQUEST_BYTES} bytes`);
  });
});

describe("the status", () => {
  it("parses what formatStatus writes", () => {
    expect(parseStatus(formatStatus(STATUS))).toEqual(STATUS);
  });

  it("parses a running status with nothing finished yet", () => {
    const running: UpdateStatus = {
      ...STATUS,
      state: "running",
      step: "checking",
      reason: null,
      detail: null,
      snapshot: null,
      finishedAt: null,
    };

    expect(parseStatus(formatStatus(running))).toEqual(running);
  });

  it("refuses an extra or a missing key", () => {
    expect(() => parseStatus(withField(STATUS, "extra", null))).toThrow(ProtocolError);
    expect(() => parseStatus(without(STATUS, "detail"))).toThrow(ProtocolError);
  });

  it.each([
    ["format", 0],
    ["requestId", "x"],
    ["fromVersion", "1.2"],
    ["toVersion", null],
    ["state", "done"],
    ["step", "downloading-twice"],
    ["reason", "out-of-luck"],
    ["reason", ""],
    ["startedAt", "2026-12-13 10:00:00"],
    ["startedAt", "2026-12-13T10:00:00+01:00"],
    ["updatedAt", 1_700_000_000],
    ["finishedAt", "yesterday"],
    ["detail", "x".repeat(2001)],
    ["detail", 5],
    ["snapshot", "/".repeat(4097)],
  ])("refuses %s %j", (key, value) => {
    expect(() => parseStatus(withField(STATUS, key, value))).toThrow(ProtocolError);
  });
});

describe("the field checks", () => {
  it("knows a request id and a version", () => {
    expect(isRequestId(REQUEST.requestId)).toBe(true);
    expect(isRequestId(42)).toBe(false);
    expect(isVersion("0.0.0")).toBe(true);
    expect(isVersion("1.0.0 ")).toBe(false);
  });

  it.each(["1.4.0-beta.1", "1.4.0-rc.10", "1.4.0-0", "1.4.0-x-1.2"])(
    "takes the beta %s",
    (version) => {
      expect(isVersion(version)).toBe(true);
    },
  );

  it.each(["1.4.0-", "1.4.0-beta.01", "1.4.0-beta..1", "1.4.0-beta.1+build", "1.4.0-beta_1"])(
    "refuses %j",
    (version) => {
      expect(isVersion(version)).toBe(false);
    },
  );
});
