import type { Editor } from "@tiptap/core";
import { useRef, useState } from "react";
import type * as React from "react";
import { Button } from "../Button/index.ts";
import { Dialog } from "../Dialog/index.ts";
import { Input } from "../Input/index.ts";
import { isAllowedLinkAddress, normaliseLinkAddress } from "./extensions.ts";
import type { MarkdownEditorLabels } from "./labels.ts";

export interface LinkDialogProps {
  editor: Editor;
  labels: MarkdownEditorLabels;
  onClose: () => void;
}

/**
 * Adds, changes or removes the link at the editor's selection. With nothing selected, the address
 * is inserted as the link's text. Rendered only while open, so it starts from the current link.
 *
 * It has no `<form>`: the native `<dialog>` stays inside the editor in the DOM, and a screen's form
 * around the editor would hold it, so saving a link would send the screen's form too.
 */
export function LinkDialog({ editor, labels, onClose }: LinkDialogProps) {
  const addressRef = useRef<HTMLInputElement>(null);
  const onLink = editor.isActive("link");
  const [address, setAddress] = useState(() => {
    const href: unknown = editor.getAttributes("link")["href"];
    return typeof href === "string" ? href : "";
  });
  const [invalid, setInvalid] = useState(false);

  const save = (): void => {
    const href = normaliseLinkAddress(address);
    if (!isAllowedLinkAddress(href)) {
      setInvalid(true);
      return;
    }
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !onLink) {
      chain.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] });
    } else {
      chain.extendMarkRange("link").setLink({ href });
    }
    chain.run();
    onClose();
  };

  const remove = (): void => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      closeLabel={labels.close}
      title={labels.linkDialogTitle}
      initialFocus={addressRef}
      actions={
        <>
          {onLink && (
            <Button variant="danger-ghost" onClick={remove}>
              {labels.removeLink}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {labels.cancel}
          </Button>
          <Button onClick={save}>{labels.saveLink}</Button>
        </>
      }
    >
      <Input
        ref={addressRef}
        type="url"
        inputMode="url"
        autoComplete="off"
        enterKeyHint="done"
        label={labels.linkAddress}
        value={address}
        error={invalid ? labels.invalidLinkAddress : undefined}
        onChange={(event) => {
          setAddress(event.target.value);
          setInvalid(false);
        }}
        onKeyDown={(event: React.KeyboardEvent<HTMLInputElement>) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          // Enter would send a screen's form around the editor instead.
          event.preventDefault();
          save();
        }}
      />
    </Dialog>
  );
}
