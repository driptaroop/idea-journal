import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bot,
  Clipboard,
  Check,
  Plus,
  KeyRound,
  ShieldCheck,
  Trash2,
  FileDown,
} from "lucide-react";
import { Modal } from "../shared/modal";
import { api, result, revision, type Model } from "./api";

type Token = Model["AgentToken"];
type Permission = Model["Permission"];
const options: Record<Permission, string> = {
  read: "Search and read ideas, files and activity.",
  append: "Add findings and search observations.",
  write: "Create and edit ideas, research and shared records.",
  permanent_delete: "Permanently remove records with confirmation.",
  delete: "Move ideas to Trash.",
  export: "Export the library.",
  import: "Import library data.",
};
const names: Record<Permission, string> = {
  read: "Read",
  append: "Append only",
  write: "Write",
  permanent_delete: "Permanent delete",
  delete: "Delete",
  export: "Export",
  import: "Import",
};
const permissions = Object.keys(options) as Permission[];
const date = (v: string) =>
  new Date(v).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

function TokenDialog({
  close,
  reload,
  token,
}: {
  close: () => void;
  reload: () => void;
  token?: Token;
}) {
  const [issued, setIssued] = useState<Model["IssuedToken"]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, mark] = useState(false);
  async function save(form: FormData) {
    setBusy(true);
    setError("");
    try {
      if (token) {
        await result(
          api.DELETE("/tokens/{id}", {
            params: {
              path: { id: token.id },
              header: revision(token.revision),
            },
          }),
        );
        close();
      } else {
        const expires = String(form.get("expires"));
        const allowed = form.getAll("permissions") as Permission[];
        if (!allowed.length) throw new Error("Choose at least one permission.");
        // Keep the single reveal out of query caches and browser storage.
        const data = await result(
          api.POST("/tokens", {
            body: {
              name: String(form.get("name")).trim(),
              permissions: allowed,
              expiresAt: expires ? new Date(expires).toISOString() : undefined,
            },
          }),
        );
        setIssued(data);
      }
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        issued ? "Copy your token" : token ? "Revoke token?" : "New agent token"
      }
      close={() => {
        if (!busy) close();
      }}
    >
      {issued ? (
        <div className="token-reveal">
          <p>
            Save the secret for <strong>{issued.token.name}</strong> in your
            agent’s secret manager as <code>IDEA_JOURNAL_TOKEN</code>. You can only see
            it here once.
          </p>
          <textarea
            readOnly
            aria-label="Token secret"
            value={issued.secret}
            onFocus={(e) => e.target.select()}
          />
          <div className="page-actions">
            <button
              className="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(issued.secret);
                  mark(true);
                } catch {
                  setError("Select the secret and copy it manually.");
                }
              }}
            >
              {copied ? <Check /> : <Clipboard />}
              {copied ? "Copied" : "Copy token"}
            </button>
            <button className="subtle" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form
          className="idea-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save(new FormData(e.currentTarget));
          }}
        >
          {token ? (
            <p>
              Revoke access for <strong>{token.name}</strong> immediately? Its
              previous activity will remain in the library.
            </p>
          ) : (
            <>
              <label>
                Token name
                <input
                  name="name"
                  required
                  maxLength={240}
                  placeholder="Market research"
                />
              </label>
              <label>
                Expires at (optional, local time)
                <input type="datetime-local" name="expires" />
              </label>
              <fieldset className="grant-list">
                <legend>Permissions</legend>
                {permissions.map((key) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      name="permissions"
                      value={key}
                      aria-label={names[key]}
                      defaultChecked={key === "read"}
                    />
                    <span>
                      <b>{names[key]}</b> {options[key]}
                    </span>
                  </label>
                ))}
              </fieldset>
              <small>
                Permissions are independent. Grant only what this agent needs.
              </small>
            </>
          )}
          <button
            type="submit"
            className={token ? "primary danger" : "primary"}
            disabled={busy}
          >
            {token ? "Revoke token" : "Create token"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}

export default function Agents() {
  const [modal, show] = useState<Token | "issue">();
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useQuery({
    queryKey: ["tokens", page],
    queryFn: () =>
      result(api.GET("/tokens", { params: { query: { page, size: 15 } } })),
    refetchInterval: 15000,
  });
  return (
    <main className="live-page agent-page">
      <div className="live-heading">
        <h1>Agent access</h1>
        <button className="primary" onClick={() => show("issue")}>
          <Plus />
          New token
        </button>
      </div>
      <div className="live-grid">
        <section>
          <h2>
            <KeyRound />
            API tokens
          </h2>
          {error ? (
            <p role="alert">{error.message}</p>
          ) : !data ? (
            <p>Loading tokens…</p>
          ) : !data.items.length ? (
            <p className="quiet">
              No tokens here. Create a separate token for each agent you
              connect.
            </p>
          ) : (
            data.items.map((token) => (
              <article className="token-line" key={token.id}>
                <div className="token-title">
                  <strong>
                    <Bot />
                    {token.name}
                  </strong>
                  <button
                    className="link"
                    onClick={() => show(token)}
                    aria-label={"Revoke " + token.name}
                  >
                    <Trash2 />
                    Revoke
                  </button>
                </div>
                <div className="token-grants">
                  {token.permissions.map((p) => (
                    <span key={p}>{names[p]}</span>
                  ))}
                </div>
                <small>
                  Created {date(token.createdAt)} ·{" "}
                  {token.lastUsedAt
                    ? "Last used " + date(token.lastUsedAt)
                    : "Never used"}
                </small>
                <small>
                  {!token.expiresAt
                    ? "No expiration"
                    : (Date.parse(token.expiresAt) <= Date.now()
                        ? "Expired "
                        : "Expires ") + date(token.expiresAt)}
                </small>
              </article>
            ))
          )}
          {data && (page > 1 || page * data.size < data.total) && (
            <div className="page-actions">
              <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <button
                disabled={page * data.size >= data.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </section>
        <aside>
          <h2>
            <ShieldCheck />
            Connect an agent
          </h2>
          <p>
            Start with Read. Add Append only to let an agent contribute findings
            without changing existing research.
          </p>
          <p>
            Set <code>IDEA_JOURNAL_API_URL</code> to the address below in the agent’s
            environment. Give the agent the secret separately as{" "}
            <code>IDEA_JOURNAL_TOKEN</code>.
          </p>
          <code className="endpoint">{location.origin}/api/v1</code>
          <p>
            Use a local agent for a loopback address. Keep the token out of
            prompts and project files.
          </p>
          <p>
            Import the <code>.skill</code> package in your agent, or extract it
            as a ZIP into its skills directory. Keep the entire folder together.
          </p>
          <a
            href="/skills/idea-journal-research.skill"
            download="idea-journal-research.skill"
          >
            <FileDown />
            Download companion skill
          </a>
        </aside>
      </div>
      {modal && (
        <TokenDialog
          token={modal === "issue" ? undefined : modal}
          close={() => show(undefined)}
          reload={() => {
            setPage(1);
            void refetch();
          }}
        />
      )}
    </main>
  );
}
