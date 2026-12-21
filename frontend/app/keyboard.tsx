import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Keyboard } from "lucide-react";
import { Modal } from "../shared/modal";

export function Skip() {
  return (
    <button
      className="skip-content"
      onClick={() => {
        const main = document.querySelector("main");
        if (main) {
          main.tabIndex = -1;
          main.focus();
        }
      }}
    >
      Skip to content
    </button>
  );
}

export function useShortcuts(
  active: boolean,
  capture: (value: boolean) => void,
) {
  const [open, show] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (!active) {
      show(false);
      return;
    }
    let observer: MutationObserver | undefined;
    function handle(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        document.querySelector(
          '[role="dialog"],[role="menu"],[role="listbox"]:not([hidden])',
        )
      )
        return;
      const command = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      const plain =
        !command &&
        !event.altKey &&
        !event.shiftKey &&
        !(
          event.target instanceof Element &&
          event.target.closest("input,textarea,select,[contenteditable=true]")
        );
      if (
        (plain && key === "/") ||
        (command && !event.altKey && !event.shiftKey && key === "k")
      ) {
        event.preventDefault();
        function focus() {
          const field = document.getElementById("library-search");
          if (field instanceof HTMLInputElement) {
            field.focus();
            field.select();
            observer?.disconnect();
            return true;
          }
          return false;
        }
        if (focus()) return;
        observer?.disconnect();
        observer = new MutationObserver(focus);
        observer.observe(document.getElementById("root")!, {
          subtree: true,
          childList: true,
        });
        void navigate({ to: "/browse" });
      } else if (
        (plain || event.altKey) &&
        !command &&
        !event.shiftKey &&
        event.code === "KeyN"
      ) {
        event.preventDefault();
        capture(true);
      } else if (command && !event.altKey && event.code === "Slash") {
        event.preventDefault();
        show(true);
      }
    }
    window.addEventListener("keydown", handle);
    return () => {
      window.removeEventListener("keydown", handle);
      observer?.disconnect();
    };
  }, [active, navigate, capture]);
  return { open, show };
}
export function KeyboardHelp({ open, show }: ReturnType<typeof useShortcuts>) {
  return (
    <>
      <button
        className="link"
        aria-keyshortcuts="Control+/ Meta+/"
        onClick={() => show(true)}
      >
        <Keyboard />
        Keyboard shortcuts
      </button>
      {open && (
        <Modal title="Keyboard shortcuts" close={() => show(false)}>
          <dl className="key-list">
            <dt>Search the library</dt>
            <dd>
              <kbd>/</kbd> or <kbd>Ctrl</kbd> + <kbd>K</kbd>
            </dd>
            <dt>New idea</dt>
            <dd>
              <kbd>N</kbd> or <kbd>Alt</kbd> + <kbd>N</kbd>
            </dd>
            <dt>Move between previews</dt>
            <dd>
              <kbd>↑</kbd> <kbd>↓</kbd>
            </dd>
            <dt>Show shortcuts</dt>
            <dd>
              <kbd>Ctrl</kbd> + <kbd>/</kbd>
            </dd>
            <dt>Close or cancel</dt>
            <dd>
              <kbd>Esc</kbd>
            </dd>
          </dl>
          <p>On Mac, use Command for Ctrl and Option for Alt.</p>
          <p>
            To reorder ideas in manual order, tab to a reorder handle. Press
            Space, move with the arrow keys, then press Space again to drop.
          </p>
        </Modal>
      )}
    </>
  );
}
