import { Dialog } from "radix-ui";
import { useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  wide?: boolean;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const focus = useRef(document.activeElement as HTMLElement);
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={wide ? "dialog wide" : "dialog"}
          aria-describedby={undefined}
          onEscapeKeyDown={(e) => {
            if (
              document.activeElement?.matches(
                '.tag-field [aria-expanded="true"], .idea-icons:has([aria-expanded="true"]) :focus',
              )
            )
              e.preventDefault();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            focus.current?.focus({ preventScroll: true });
          }}
        >
          <div className="between dialogtitle">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <button aria-label="Close" className="icon">
                <X />
              </button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
