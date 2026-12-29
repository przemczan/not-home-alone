import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FolderPathInput,
  type FolderPathInputProps,
  type FolderSuggestionFetcher,
  type FolderSuggestionList,
} from "./FolderPathInput.tsx";

const tree: Readonly<Record<string, FolderSuggestionList>> = {
  "/": { folders: ["bin", "home", "srv", "usr", "var"], truncated: false },
  "/.": { folders: [".cache", ".config"], truncated: false },
  "/srv/": { folders: ["backup", "nothomealone"], truncated: false },
  "/srv/nothomealone/": { folders: [], truncated: false },
  "/var/": { folders: ["lib", "log"], truncated: true },
};

/** Answers from `tree`, recording every path asked for. */
function fakeServer() {
  return vi.fn<FolderSuggestionFetcher>((path) =>
    Promise.resolve(tree[path] ?? { folders: [], truncated: false }),
  );
}

function Folder({
  onSubmit = (event) => event.preventDefault(),
  ...props
}: Partial<FolderPathInputProps> & {
  readonly onSubmit?: (event: React.FormEvent) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <form onSubmit={onSubmit}>
      <FolderPathInput
        label="Folder"
        value={value}
        onChange={setValue}
        fetchSuggestions={fakeServer()}
        debounceMs={0}
        {...props}
      />
    </form>
  );
}

const input = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Folder" });
const optionNames = () => screen.queryAllByRole("option").map((option) => option.textContent);

describe("FolderPathInput", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists the top folders once / is typed, and asks nothing before the field is used", async () => {
    const fetch = fakeServer();
    render(<Folder fetchSuggestions={fetch} />);
    expect(fetch).not.toHaveBeenCalled();

    await userEvent.type(input(), "/");
    await waitFor(() => {
      expect(optionNames()).toEqual(["bin/", "home/", "srv/", "usr/", "var/"]);
    });
    expect(input().getAttribute("aria-expanded")).toBe("true");
    expect(input().getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);
    expect(fetch).toHaveBeenCalledWith("/", expect.any(AbortSignal));
  });

  it("filters by the typed part, those starting with it first, case-sensitively", async () => {
    render(<Folder />);
    await userEvent.type(input(), "/s");
    await waitFor(() => {
      expect(optionNames()).toEqual(["srv/", "usr/"]);
    });
    await userEvent.type(input(), "R");
    expect(screen.getByText("No matching folders")).toBeTruthy();
    expect(optionNames()).toEqual([]);
  });

  it("completes one folder per Tab and lists the next one's folders", async () => {
    const fetch = fakeServer();
    render(<Folder fetchSuggestions={fetch} />);
    await userEvent.type(input(), "/sr");
    await waitFor(() => {
      expect(optionNames()).toEqual(["srv/", "usr/"]);
    });

    await userEvent.tab();
    expect(input().value).toBe("/srv/");
    expect(document.activeElement).toBe(input());
    await waitFor(() => {
      expect(optionNames()).toEqual(["backup/", "nothomealone/"]);
    });

    // A part typed, nothing highlighted: Tab takes the first.
    await userEvent.type(input(), "n");
    await userEvent.tab();
    expect(input().value).toBe("/srv/nothomealone/");
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(["/", "/srv/", "/srv/nothomealone/"]);
  });

  it("leaves the field on Tab right after a / unless a folder is highlighted", async () => {
    render(
      <>
        <Folder />
        <button type="button">Save</button>
      </>,
    );
    await userEvent.type(input(), "/srv");
    await userEvent.tab();
    expect(input().value).toBe("/srv/");
    await screen.findByRole("option", { name: "backup/" });

    await userEvent.keyboard("{ArrowDown}");
    await userEvent.tab();
    expect(input().value).toBe("/srv/backup/");
    expect(document.activeElement).toBe(input());

    await userEvent.tab();
    expect(input().value).toBe("/srv/backup/");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Save" }));
  });

  it("holds Tab while the folders of a typed part are loading", async () => {
    const fetch = vi.fn<FolderSuggestionFetcher>(() => new Promise(() => undefined));
    render(
      <>
        <Folder fetchSuggestions={fetch} />
        <button type="button">Save</button>
      </>,
    );
    await userEvent.type(input(), "/sr");
    await screen.findByText("Loading folders…");
    await userEvent.tab();
    expect(input().value).toBe("/sr");
    expect(document.activeElement).toBe(input());
  });

  it("moves the highlight with the arrows and completes with Enter, not submitting", async () => {
    const onSubmit = vi.fn<(event: React.FormEvent) => void>((event) => event.preventDefault());
    render(<Folder onSubmit={onSubmit} />);
    await userEvent.type(input(), "/srv/");
    await waitFor(() => {
      expect(optionNames()).toEqual(["backup/", "nothomealone/"]);
    });

    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    const highlighted = screen.getByRole("option", { name: "nothomealone/" });
    expect(highlighted.getAttribute("aria-selected")).toBe("true");
    expect(input().getAttribute("aria-activedescendant")).toBe(highlighted.id);

    await userEvent.keyboard("{Enter}");
    expect(input().value).toBe("/srv/nothomealone/");
    expect(onSubmit).not.toHaveBeenCalled();
    // An empty folder says so.
    expect(await screen.findByText("No matching folders")).toBeTruthy();
  });

  it("completes a folder on click", async () => {
    render(<Folder />);
    await userEvent.type(input(), "/");
    await userEvent.click(await screen.findByRole("option", { name: "var/" }));
    expect(input().value).toBe("/var/");
    expect(document.activeElement).toBe(input());
  });

  it("closes on Escape, and Tab then leaves the field", async () => {
    render(
      <>
        <Folder />
        <button type="button">Save</button>
      </>,
    );
    await userEvent.type(input(), "/");
    await screen.findByRole("option", { name: "bin/" });

    await userEvent.keyboard("{Escape}");
    expect(input().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("listbox")).toBeNull();

    await userEvent.tab();
    expect(input().value).toBe("/");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Save" }));
  });

  it("asks again only when the folder before the last / changes", async () => {
    const fetch = fakeServer();
    render(<Folder fetchSuggestions={fetch} />);
    await userEvent.type(input(), "/srv/noth");
    await screen.findByRole("option", { name: "nothomealone/" });
    await userEvent.type(input(), "{Backspace}{Backspace}");
    await screen.findByRole("option", { name: "nothomealone/" });

    expect(fetch.mock.calls.map(([path]) => path)).toEqual(["/", "/srv/"]);
  });

  it("asks for hidden folders only once the typed part starts with a dot", async () => {
    const fetch = fakeServer();
    render(<Folder fetchSuggestions={fetch} />);
    await userEvent.type(input(), "/.c");
    await waitFor(() => {
      expect(optionNames()).toEqual([".cache/", ".config/"]);
    });
    // "/" itself may or may not be asked before the dot is typed.
    expect(fetch.mock.calls.at(-1)?.[0]).toBe("/.");
    expect(fetch.mock.calls.every(([path]) => path === "/" || path === "/.")).toBe(true);
  });

  it("says when more folders weren't listed", async () => {
    render(<Folder />);
    await userEvent.type(input(), "/var/");
    expect(await screen.findByText("More folders not shown. Type more of the name.")).toBeTruthy();
  });

  it("asks again with the typed part in a folder with more folders than were listed", async () => {
    const fetch = fakeServer();
    render(<Folder fetchSuggestions={fetch} />);
    await userEvent.type(input(), "/var/");
    await screen.findByRole("option", { name: "lib/" });
    await userEvent.type(input(), "lo");
    await waitFor(() => {
      expect(fetch.mock.calls.at(-1)?.[0]).toBe("/var/lo");
    });
    // Once /var/ answered truncated, every ask in it holds the typed part.
    const paths = fetch.mock.calls.map(([path]) => path);
    const afterTruncated = paths.slice(paths.indexOf("/var/") + 1);
    expect(afterTruncated.length).toBeGreaterThan(0);
    expect(afterTruncated.every((path) => path.startsWith("/var/l"))).toBe(true);
  });

  it("shows a loading row, and drops an answer that comes too late", async () => {
    const pending = new Map<string, (list: FolderSuggestionList) => void>();
    const signals = new Map<string, AbortSignal>();
    const fetch = vi.fn<FolderSuggestionFetcher>(
      (path, signal) =>
        new Promise((resolve) => {
          pending.set(path, resolve);
          signals.set(path, signal);
        }),
    );
    render(
      <Folder
        fetchSuggestions={fetch}
        messages={{ loading: "Wait…", empty: "None", truncated: "More" }}
      />,
    );

    await userEvent.type(input(), "/");
    expect(await screen.findByText("Wait…")).toBeTruthy();
    expect(screen.getByRole("listbox").getAttribute("aria-busy")).toBe("true");

    await userEvent.type(input(), "srv/");
    await waitFor(() => {
      expect(pending.has("/srv/")).toBe(true);
    });
    expect(signals.get("/")?.aborted).toBe(true);

    pending.get("/")?.({ folders: ["bin"], truncated: false });
    pending.get("/srv/")?.({ folders: ["backup"], truncated: false });
    expect(await screen.findByRole("option", { name: "backup/" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "bin/" })).toBeNull();
  });

  it("waits for typing to pause before asking", async () => {
    vi.useFakeTimers();
    const fetch = fakeServer();
    render(<Folder fetchSuggestions={fetch} debounceMs={50} />);
    for (const typed of ["/", "/srv/", "/srv/nothomealone/"]) {
      fireEvent.change(input(), { target: { value: typed } });
      act(() => {
        vi.advanceTimersByTime(49);
      });
    }
    expect(fetch).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(["/srv/nothomealone/"]);
  });
});
