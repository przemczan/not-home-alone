import { fireEvent, render, screen } from "@testing-library/react";
import { createPortal } from "react-dom";
import { expect, it, vi } from "vitest";
import { useLongPress } from "./use-long-press.ts";

it("answers a press on the element, not one in a menu it shows elsewhere on the page", () => {
  const onLongPress = vi.fn<() => void>();
  function Message() {
    return (
      <div {...useLongPress(onLongPress)}>
        <span>Message</span>
        {createPortal(<span>Menu item</span>, document.body)}
      </div>
    );
  }
  render(<Message />);

  fireEvent.contextMenu(screen.getByText("Menu item"));
  expect(onLongPress).not.toHaveBeenCalled();
  fireEvent.contextMenu(screen.getByText("Message"));
  expect(onLongPress).toHaveBeenCalledOnce();
});
