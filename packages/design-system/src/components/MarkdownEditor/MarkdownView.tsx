import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect } from "react";
import { cn } from "../../lib/cn.ts";
import { markdownExtensions } from "./extensions.ts";
import { proseAttribute, proseClasses } from "./prose.ts";

export interface MarkdownViewProps {
  /** The text, as Markdown. */
  value: string;
  /** Classes for the text's container. */
  className?: string | undefined;
}

/**
 * Formatted text from Markdown, for reading: the same parser and formats as MarkdownEditor. The
 * text goes through the editor's schema, never `innerHTML`, so raw HTML it doesn't know, such as
 * `<script>`, stays text, and a link keeps only an http, https, mailto or relative address.
 *
 * @example
 * <MarkdownView value={note.text} />
 */
export function MarkdownView({ value, className }: MarkdownViewProps) {
  const editor = useEditor({
    extensions: markdownExtensions(),
    content: value,
    contentType: "markdown",
    editable: false,
    // Tiptap would add a <style> element, which the CSP refuses; proseClasses style the content.
    injectCSS: false,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      // Tiptap names its element a textbox; read-only text is a plain container.
      attributes: {
        role: "presentation",
        [proseAttribute]: "",
        class: cn(proseClasses, className),
      },
    },
  });

  useEffect(() => {
    if (value !== editor.getMarkdown()) {
      editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
    }
  }, [editor, value]);

  return <EditorContent editor={editor} />;
}
