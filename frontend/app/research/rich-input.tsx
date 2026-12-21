import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Bold, Italic, List, Quote } from "lucide-react";
import { useState, useRef, useLayoutEffect } from "react";

export default function RichInput({
  initial,
  label,
}: {
  initial: string;
  label: string;
}) {
  const [value, setValue] = useState(initial);
  const field = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);
  useLayoutEffect(() => {
    if (dirty.current)
      field.current?.dispatchEvent(new Event("draftchange", { bubbles: true }));
  }, [value]);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        underline: false,
        link: { openOnClick: false, autolink: false },
      }),
      Markdown,
    ],
    content: initial,
    contentType: "markdown",
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": label,
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor }) => {
      dirty.current = true;
      setValue(editor.getMarkdown());
    },
  });
  return (
    <div className="rich-field">
      <span>{label}</span>
      <input ref={field} type="hidden" name="content" value={value} />
      <div className="writing-tools">
        {(
          [
            ["Bold", Bold, () => editor?.chain().focus().toggleBold().run()],
            [
              "Italic",
              Italic,
              () => editor?.chain().focus().toggleItalic().run(),
            ],
            [
              "List",
              List,
              () => editor?.chain().focus().toggleBulletList().run(),
            ],
            [
              "Quote",
              Quote,
              () => editor?.chain().focus().toggleBlockquote().run(),
            ],
          ] as const
        ).map(([name, Icon, action]) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            onClick={action}
          >
            <Icon />
          </button>
        ))}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
