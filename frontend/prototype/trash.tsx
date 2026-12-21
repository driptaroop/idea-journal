import { useState } from "react";
import { Trash2, Undo2, LibraryBig } from "lucide-react";
import { Modal } from "./modal";
import { Glyph } from "./idea-icons";
import { Status } from "./art";
import type { Idea } from "./data";
import type { Workspace } from "./workspace";

export function DeleteIdea({ idea, w }: { idea: Idea; w: Workspace }) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const permanent = !!idea.trashedAt;
  const label = permanent ? "Delete permanently" : "Move to Trash";
  function close() {
    setConfirm(false);
    setError("");
  }
  return (
    <>
      <button
        className={permanent ? "link danger" : "icon danger"}
        title={label}
        aria-label={permanent ? label : "Delete idea"}
        onClick={() => setConfirm(true)}
      >
        <Trash2 />
        {permanent && label}
      </button>
      {confirm && (
        <Modal title={label + "?"} close={close}>
          <p>
            <strong>{idea.title}</strong>
          </p>
          <p>
            {permanent
              ? "This permanently removes the idea, research, implementation plan, drafts and files. You can’t undo this."
              : "You can restore this idea and its research, plan and files from Trash at any time."}
          </p>
          {error && <p role="alert">{error}</p>}
          <footer>
            <button className="outlined" onClick={close}>
              Cancel
            </button>
            <button
              className="primary danger"
              onClick={() => {
                const failure = w.changeTrash(
                  idea,
                  permanent ? "purge" : "trash",
                );
                if (failure) setError(failure);
                else close();
              }}
            >
              {label}
            </button>
          </footer>
        </Modal>
      )}
    </>
  );
}

export function Trash({ w }: { w: Workspace }) {
  const [error, setError] = useState("");
  return (
    <div className="home-page trash-page">
      <h1>
        Trash <small>{w.trash.length}</small>
      </h1>
      {w.trash.length ? (
        <>
          <p>Ideas stay here until you restore or permanently delete them.</p>
          {error && <p role="alert">{error}</p>}
          <ul>
            {w.trash.map((idea) => (
              <li key={idea.id}>
                <div>
                  <Status i={idea} />
                  {w.draftOwner === idea.id && (
                    <small>Restore to resume your draft</small>
                  )}
                  <h2>
                    <Glyph idea={idea} />
                    {idea.title}
                  </h2>
                  <small>
                    Deleted{" "}
                    {new Date(idea.trashedAt!).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    · {idea.findings.length}{" "}
                    {idea.findings.length === 1 ? "finding" : "findings"}
                  </small>
                </div>
                <div className="inline wrap">
                  <button
                    className="outlined"
                    onClick={() =>
                      setError(w.changeTrash(idea, "restore") ?? "")
                    }
                  >
                    <Undo2 />
                    Restore
                  </button>
                  <DeleteIdea w={w} idea={idea} />
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p>Trash is empty. Deleted ideas will appear here.</p>
          <button className="outlined" onClick={() => w.browse()}>
            <LibraryBig />
            Browse ideas
          </button>
        </>
      )}
    </div>
  );
}
