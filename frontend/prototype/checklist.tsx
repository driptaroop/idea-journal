import { useRef, useState } from "react";
import { Pencil, Plus, Trash2, Check, X, CircleCheck } from "lucide-react";
import { newId, type Idea, type ResearchTask } from "./data";
import type { Workspace } from "./workspace";

export function Checklist({
  idea,
  save,
}: {
  idea: Idea;
  save: Workspace["saveTask"];
}) {
  const tasks = idea.researchTasks ?? [];
  const pending = tasks.filter((task) => !task.done);
  const done = tasks.filter((task) => task.done);
  const [title, setTitle] = useState("");
  const [edit, setEdit] = useState<ResearchTask>();
  const [remove, setRemove] = useState<ResearchTask>();
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  function cancel() {
    setEdit(undefined);
    setRemove(undefined);
    setError("");
    input.current?.focus();
  }

  function row(task: ResearchTask) {
    const editing = edit?.id === task.id;
    return (
      <li key={task.id}>
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const text = String(
                new FormData(e.currentTarget).get("title"),
              ).trim();
              if (!text) return;
              const failure = save(idea, task, { ...task, title: text });
              if (failure) return setError(failure);
              cancel();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                cancel();
              }
            }}
          >
            <input
              aria-label="Edit task"
              autoFocus
              defaultValue={task.title}
              name="title"
              required
              pattern=".*\S.*"
              maxLength={240}
            />
            <button className="icon" aria-label="Save task">
              <Check />
            </button>
            <button
              type="button"
              className="icon"
              aria-label="Cancel edit"
              onClick={cancel}
            >
              <X />
            </button>
          </form>
        ) : (
          <>
            <label>
              <input
                type="checkbox"
                id={"task-" + task.id}
                checked={task.done}
                onChange={(event) => {
                  const checkbox = event.currentTarget;
                  const follow = checkbox.matches(":focus-visible");
                  const failure = save(idea, task, {
                    ...task,
                    done: !task.done,
                  });
                  setError(failure ?? "");
                  if (!failure && follow) {
                    // Moving between lists remounts this checkbox.
                    requestAnimationFrame(() =>
                      document.getElementById(checkbox.id)?.focus(),
                    );
                  }
                }}
              />
              <span>{task.title}</span>
            </label>
            {remove?.id === task.id ? (
              <div
                className="inline"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    cancel();
                  }
                }}
              >
                <button
                  className="link"
                  onClick={() => {
                    const failure = save(idea, task);
                    if (failure) return setError(failure);
                    cancel();
                  }}
                >
                  Remove
                </button>
                <button
                  className="icon"
                  autoFocus
                  aria-label="Keep task"
                  onClick={cancel}
                >
                  <X />
                </button>
              </div>
            ) : (
              <div>
                <button
                  className="icon"
                  aria-label={"Edit task " + task.title}
                  onClick={() => {
                    setRemove(undefined);
                    setEdit(task);
                  }}
                >
                  <Pencil />
                </button>
                <button
                  className="icon"
                  aria-label={"Remove task " + task.title}
                  onClick={() => {
                    setEdit(undefined);
                    setRemove(task);
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            )}
          </>
        )}
      </li>
    );
  }
  return (
    <section className="checklist">
      <div className="between">
        <h2>Research to-do</h2>
        {!!tasks.length && (
          <small role="status">
            {done.length} of {tasks.length} done
          </small>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          const failure = save(idea, undefined, {
            id: newId(),
            title: title.trim(),
            done: false,
          });
          setError(failure ?? "");
          if (!failure) setTitle("");
          input.current?.focus();
        }}
      >
        <input
          ref={input}
          aria-label="New research task"
          placeholder="What needs investigating?"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={240}
        />
        <button className="primary" disabled={!title.trim()}>
          <Plus />
          Add
        </button>
      </form>
      {error && <div role="alert">{error}</div>}
      {!tasks.length && (
        <p>List questions to answer, interviews to run or sources to check.</p>
      )}
      {!!pending.length && (
        <ul aria-label="Pending research">{pending.map(row)}</ul>
      )}
      {!!done.length && (
        <>
          <h3>
            <CircleCheck />
            Completed <span>{done.length}</span>
          </h3>
          <ul aria-label="Completed research">{done.map(row)}</ul>
        </>
      )}
    </section>
  );
}
