import { DropdownMenu } from "radix-ui";
import {
  ChevronDown,
  LogOut,
  ArrowRight,
  CodeXml,
  Settings2,
} from "lucide-react";
import { useTheme } from "./workspace";
import { Mark } from "./art";
import { useEffect } from "react";

const owner = "Alex Morgan";

export function Account({
  logout,
  tools,
}: {
  logout: () => void;
  tools: () => void;
}) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className="account" aria-label={owner + " account"}>
        <span
          aria-hidden="true"
          className="avatar"
          data-initials={owner
            .split(" ")
            .map((s) => s[0])
            .join("")}
        />
        <span>{owner}</span>
        <ChevronDown />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="account-menu"
          align="end"
          sideOffset={10}
          collisionPadding={12}
        >
          <DropdownMenu.Label>
            <small>Signed in as</small>
            <strong>{owner}</strong>
            <small>Demo owner</small>
          </DropdownMenu.Label>
          <DropdownMenu.Item asChild>
            <a href="/api/" target="_blank" rel="noreferrer">
              <CodeXml /> API reference
            </a>
          </DropdownMenu.Item>
          {import.meta.env.DEV && (
            <DropdownMenu.Item onSelect={tools}>
              <Settings2 />
              Prototype tools
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item onSelect={logout}>
            <LogOut />
            Log out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function SignedOut({ login }: { login: () => void }) {
  useTheme();
  useEffect(() => {
    document.title = "Signed out · Idea Journal";
    document.body.dataset.variant = "B";
    history.replaceState(null, "", "/");
    window.scrollTo(0, 0);
  }, []);
  return (
    <main className="signed-out">
      <Mark symbol />
      <Mark symbol reverse />
      <h1>Idea Journal</h1>
      <p>You’re signed out of the demo.</p>
      <button className="primary" onClick={login}>
        Sign in as {owner}
        <ArrowRight />
      </button>
      <small>
        This preview uses a sample account. Ideas and drafts stay in this
        browser.
      </small>
    </main>
  );
}
