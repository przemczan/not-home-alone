import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config.ts";

function configErrorOf(environment: Record<string, string>): ConfigError {
  try {
    loadConfig(environment);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error("loadConfig accepted the environment");
}

describe("loadConfig", () => {
  it("applies the defaults to an empty environment", () => {
    expect(loadConfig({})).toEqual({
      dataDir: "/var/lib/nothomealone",
      listenHost: "127.0.0.1",
      listenPort: 8470,
      publicOrigin: undefined,
      logLevel: "info",
      defaultLanguage: "pl",
      production: false,
      installMethod: "script",
      updateCheck: true,
    });
  });

  it("reads every setting", () => {
    expect(
      loadConfig({
        NODE_ENV: "production",
        DATA_DIR: "/srv/family",
        LISTEN_HOST: "0.0.0.0",
        LISTEN_PORT: "9000",
        PUBLIC_ORIGIN: "https://home.example.org/",
        LOG_LEVEL: "debug",
        DEFAULT_LANGUAGE: "en",
        INSTALL_METHOD: "container",
        UPDATE_CHECK: "false",
      }),
    ).toEqual({
      dataDir: "/srv/family",
      listenHost: "0.0.0.0",
      listenPort: 9000,
      publicOrigin: "https://home.example.org",
      logLevel: "debug",
      defaultLanguage: "en",
      production: true,
      installMethod: "container",
      updateCheck: false,
    });
  });

  it("takes an empty variable as unset", () => {
    const config = loadConfig({
      LISTEN_PORT: "",
      DEFAULT_LANGUAGE: "",
      INSTALL_METHOD: "",
      UPDATE_CHECK: "",
    });
    expect(config.listenPort).toBe(8470);
    expect(config.installMethod).toBe("script");
    expect(config.updateCheck).toBe(true);
  });

  it("names every bad key in one error", () => {
    const error = configErrorOf({
      DATA_DIR: "data",
      DEFAULT_LANGUAGE: "de",
      INSTALL_METHOD: "snap",
    });
    expect(error.keys).toEqual(["DATA_DIR", "DEFAULT_LANGUAGE", "INSTALL_METHOD"]);
    expect(error.message).toContain("INSTALL_METHOD");
    expect(error.message).toContain("DATA_DIR");
    expect(error.message).toContain("DEFAULT_LANGUAGE");
  });

  it("requires PUBLIC_ORIGIN in production, along with the other problems", () => {
    expect(configErrorOf({ NODE_ENV: "production", LISTEN_PORT: "0" }).keys).toEqual([
      "LISTEN_PORT",
      "PUBLIC_ORIGIN",
    ]);
  });

  it.each(["ftp://home.example.org", "https://home.example.org/app", "home.example.org"])(
    "refuses %s as PUBLIC_ORIGIN",
    (origin) => {
      expect(configErrorOf({ PUBLIC_ORIGIN: origin }).keys).toEqual(["PUBLIC_ORIGIN"]);
    },
  );

  it.each(["0", "65536", "80.5", "http"])("refuses %s as LISTEN_PORT", (port) => {
    expect(configErrorOf({ LISTEN_PORT: port }).keys).toEqual(["LISTEN_PORT"]);
  });

  it("reads UPDATE_CHECK=true as on", () => {
    expect(loadConfig({ UPDATE_CHECK: "true" }).updateCheck).toBe(true);
  });

  it.each(["no", "0", "False"])("refuses %s as UPDATE_CHECK", (value) => {
    expect(configErrorOf({ UPDATE_CHECK: value }).keys).toEqual(["UPDATE_CHECK"]);
  });

  it("refuses an unknown LOG_LEVEL", () => {
    expect(configErrorOf({ LOG_LEVEL: "verbose" }).keys).toEqual(["LOG_LEVEL"]);
  });
});
