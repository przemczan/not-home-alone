import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toast, ToastProvider, useToast, type ToastOptions } from "./Toast.tsx";

function Trigger({ toast }: { readonly toast: ToastOptions }) {
  const { show } = useToast();
  return (
    <button type="button" onClick={() => show(toast)}>
      Sign out session
    </button>
  );
}

function renderWithProvider(toast: ToastOptions) {
  render(
    <ToastProvider>
      <Trigger toast={toast} />
    </ToastProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Toast", () => {
  it("is a status card with its title, description, action and a dismiss button", async () => {
    const onClose = vi.fn<() => void>();
    render(
      <Toast
        tone="success"
        title="Link revoked"
        description="Nobody can open it now."
        action={<button type="button">Undo</button>}
        onClose={onClose}
      />,
    );
    const toast = screen.getByRole("status");
    expect(toast.textContent).toContain("Link revoked");
    expect(toast.textContent).toContain("Nobody can open it now.");
    expect(toast.classList).toContain("shadow-md");
    expect(toast.querySelector(".text-success-foreground svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  describe("ToastProvider and useToast", () => {
    /** Sonner adds a toast on the next tick, and takes it away after its exit transition. */
    const exit = 200;

    /** Lets a dismissed toast go: Sonner marks it over two frames, then waits out its exit. */
    function dismissed() {
      for (let frame = 0; frame < 2; frame += 1) {
        act(() => {
          vi.advanceTimersByTime(20);
        });
      }
      act(() => {
        vi.advanceTimersByTime(exit);
      });
    }

    it("has an empty Notifications live region before any toast, and shows toasts in it", async () => {
      renderWithProvider({ tone: "success", title: "Session signed out" });
      const region = screen.getByRole("region", { name: "Notifications" });
      expect(region.getAttribute("aria-live")).toBe("polite");
      expect(region.textContent).toBe("");
      await userEvent.click(screen.getByRole("button", { name: "Sign out session" }));
      expect(await within(region).findByText("Session signed out")).toBeTruthy();
      // One live region: the cards inside don't announce again.
      expect(within(region).queryAllByRole("status")).toHaveLength(0);
    });

    it("removes a toast after its duration, 5 seconds by default", () => {
      vi.useFakeTimers();
      renderWithProvider({ title: "Settings saved" });
      fireEvent.click(screen.getByRole("button", { name: "Sign out session" }));
      act(() => {
        vi.advanceTimersByTime(0);
      });
      expect(screen.getByText("Settings saved")).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(4999);
      });
      expect(screen.getByText("Settings saved")).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1 + exit);
      });
      expect(screen.queryByText("Settings saved")).toBeNull();
    });

    it("keeps a toast with an action 8 seconds", () => {
      vi.useFakeTimers();
      renderWithProvider({
        title: "Milk removed",
        action: <button type="button">Undo</button>,
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign out session" }));
      act(() => {
        vi.advanceTimersByTime(7999);
      });
      expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1 + exit);
      });
      expect(screen.queryByText("Milk removed")).toBeNull();
    });

    it("keeps a toast with duration 0 until it is dismissed", () => {
      vi.useFakeTimers();
      renderWithProvider({ title: "Upload complete", duration: 0 });
      fireEvent.click(screen.getByRole("button", { name: "Sign out session" }));
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByText("Upload complete")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      dismissed();
      expect(screen.queryByText("Upload complete")).toBeNull();
    });

    it("returns the toast's id, which dismiss() takes", () => {
      vi.useFakeTimers();
      let dismiss: (() => void) | undefined;
      function Dismisser() {
        const toast = useToast();
        return (
          <button
            type="button"
            onClick={() => {
              const id = toast.show({ title: "Link copied", duration: 0 });
              dismiss = () => toast.dismiss(id);
            }}
          >
            Copy
          </button>
        );
      }
      render(
        <ToastProvider>
          <Dismisser />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      act(() => {
        vi.advanceTimersByTime(0);
      });
      expect(screen.getByText("Link copied")).toBeTruthy();
      act(() => dismiss?.());
      dismissed();
      expect(screen.queryByText("Link copied")).toBeNull();
    });

    it("stacks several toasts, three in view at most", async () => {
      renderWithProvider({ title: "Link revoked", duration: 0 });
      const button = screen.getByRole("button", { name: "Sign out session" });
      for (let shown = 0; shown < 4; shown += 1) await userEvent.click(button);
      await waitFor(() => {
        expect(screen.getAllByText("Link revoked")).toHaveLength(4);
      });
      const toasts = [...document.querySelectorAll("[data-sonner-toast]")];
      expect(toasts.map((toast) => toast.getAttribute("data-visible"))).toEqual([
        "true",
        "true",
        "true",
        "false",
      ]);
    });

    it("fails clearly without a provider", () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      expect(() => render(<Trigger toast={{ title: "x" }} />)).toThrow(
        "useToast() needs a <ToastProvider> above it.",
      );
    });
  });
});
