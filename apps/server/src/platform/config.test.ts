import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig, releaseFfmpegDir } from "./config.ts";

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
      updateCheckApiOrigin: "https://api.github.com",
      updateCheckRepository: undefined,
      ffmpegDir: releaseFfmpegDir(process.execPath),
      demoMode: false,
      appleSignInOrigin: undefined,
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
        FFMPEG_DIR: "/opt/ffmpeg/bin",
        DEMO_MODE: "true",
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
      updateCheckApiOrigin: "https://api.github.com",
      updateCheckRepository: undefined,
      ffmpegDir: "/opt/ffmpeg/bin",
      demoMode: true,
      appleSignInOrigin: undefined,
    });
  });

  it("takes an empty variable as unset", () => {
    const config = loadConfig({
      LISTEN_PORT: "",
      DEFAULT_LANGUAGE: "",
      INSTALL_METHOD: "",
      UPDATE_CHECK: "",
      DEMO_MODE: "",
    });
    expect(config.listenPort).toBe(8470);
    expect(config.installMethod).toBe("script");
    expect(config.updateCheck).toBe(true);
    expect(config.demoMode).toBe(false);
  });

  it("finds the release's ffmpeg beside its Node unless FFMPEG_DIR names a folder", () => {
    expect(releaseFfmpegDir("/opt/nothomealone/1.4.0/node/bin/node")).toBe(
      "/opt/nothomealone/1.4.0/ffmpeg/bin",
    );
    expect(loadConfig({ FFMPEG_DIR: "" }).ffmpegDir).toBe(releaseFfmpegDir(process.execPath));
    const error = configErrorOf({ FFMPEG_DIR: "ffmpeg/bin" });
    expect(error.keys).toEqual(["FFMPEG_DIR"]);
    expect(error.message).toContain("FFMPEG_DIR: must be an absolute path");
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

  it.each(["yes", "1", "True"])("refuses %s as DEMO_MODE", (value) => {
    expect(configErrorOf({ DEMO_MODE: value }).keys).toEqual(["DEMO_MODE"]);
  });

  it("reads the release check's development overrides outside production", () => {
    const config = loadConfig({
      UPDATE_CHECK_API_ORIGIN: "http://127.0.0.1:8479/",
      UPDATE_CHECK_REPOSITORY: "example/nothomealone",
    });
    expect(config.updateCheckApiOrigin).toBe("http://127.0.0.1:8479");
    expect(config.updateCheckRepository).toBe("example/nothomealone");
  });

  it("refuses the release check's development overrides in production", () => {
    const error = configErrorOf({
      NODE_ENV: "production",
      PUBLIC_ORIGIN: "https://home.example.org",
      UPDATE_CHECK_API_ORIGIN: "https://api.github.com",
      UPDATE_CHECK_REPOSITORY: "example/nothomealone",
    });
    expect(error.keys).toEqual(["UPDATE_CHECK_API_ORIGIN", "UPDATE_CHECK_REPOSITORY"]);
    expect(error.message).toContain("development only");
  });

  it("reads Sign in with Apple's endpoints override outside production only", () => {
    expect(loadConfig({ APPLE_SIGN_IN_ORIGIN: "http://127.0.0.1:8481/" }).appleSignInOrigin).toBe(
      "http://127.0.0.1:8481",
    );
    const error = configErrorOf({
      NODE_ENV: "production",
      PUBLIC_ORIGIN: "https://home.example.org",
      APPLE_SIGN_IN_ORIGIN: "https://appleid.apple.com",
    });
    expect(error.keys).toEqual(["APPLE_SIGN_IN_ORIGIN"]);
  });

  it.each(["ftp://api.example.org", "https://api.example.org/v3", "api.github.com"])(
    "refuses %s as UPDATE_CHECK_API_ORIGIN",
    (origin) => {
      expect(configErrorOf({ UPDATE_CHECK_API_ORIGIN: origin }).keys).toEqual([
        "UPDATE_CHECK_API_ORIGIN",
      ]);
    },
  );

  it.each(["nothomealone", "a/b/c", "owner/repo?x", "-owner/repo"])(
    "refuses %s as UPDATE_CHECK_REPOSITORY",
    (repository) => {
      expect(configErrorOf({ UPDATE_CHECK_REPOSITORY: repository }).keys).toEqual([
        "UPDATE_CHECK_REPOSITORY",
      ]);
    },
  );

  it("refuses an unknown LOG_LEVEL", () => {
    expect(configErrorOf({ LOG_LEVEL: "verbose" }).keys).toEqual(["LOG_LEVEL"]);
  });
});
