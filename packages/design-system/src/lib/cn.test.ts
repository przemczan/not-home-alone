import { describe, expect, it } from "vitest";
import { cn } from "./cn.ts";

describe("cn", () => {
  it("keeps the later of two type roles", () => {
    expect(cn("type-body", "type-label")).toBe("type-label");
  });

  it("knows the theme's named spacing, radius, shadow and container sizes", () => {
    expect(cn("px-page", "px-4")).toBe("px-4");
    expect(cn("h-control-md", "h-control-lg")).toBe("h-control-lg");
    expect(cn("w-sidebar", "w-sidebar-collapsed")).toBe("w-sidebar-collapsed");
    expect(cn("rounded-md", "rounded-lg")).toBe("rounded-lg");
    expect(cn("shadow-xs", "shadow-lg")).toBe("shadow-lg");
    expect(cn("max-w-content", "max-w-95")).toBe("max-w-95");
    expect(cn("max-w-form", "max-w-field-md")).toBe("max-w-field-md");
  });

  it("keeps the later motion and z-index token", () => {
    expect(cn("duration-fast", "duration-exit")).toBe("duration-exit");
    expect(cn("ease-out", "ease-sheet")).toBe("ease-sheet");
    expect(cn("scale-95", "scale-press")).toBe("scale-press");
    expect(cn("z-dropdown", "z-modal")).toBe("z-modal");
  });

  it("keeps classes of different groups", () => {
    expect(cn("bg-card", "text-muted-foreground", "rounded-md", "shadow-xs")).toBe(
      "bg-card text-muted-foreground rounded-md shadow-xs",
    );
  });
});
