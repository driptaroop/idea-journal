import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ListChecks, History, Pencil, Plus } from "lucide-react";
import { randomUUID } from "../../shared/uuid";
import { api, refresh, result, type Idea, type Model } from "../api";
import { Field, Remove, Sheet, allPages, editIdea, text } from "./shared";

type Task = Idea["researchTasks"][number];

export function Tasks({ idea }: { idea: Idea }) {
  const [edit, set] = useState<Task>();
  const history = useQuery({
    queryKey: ["activity", idea.id],
    queryFn: () =>
      allPages<Model["Activity"]>((page) =>
        result(
          api.GET("/activity", {
            params: { query: { ideaId: idea.id, size: 100, page } },
          }),
        ),
      ),
  });
  const update = (researchTasks: Task[]) => editIdea(idea, { researchTasks });
  const tasks = idea.researchTasks;
  const change = useMutation({ mutationFn: update, onSettled: refresh });
  const events = history.data?.filter((e) =>
    e.changedFields.includes("researchTasks"),
  );
  return (
    <div className="research-columns">
      <section>
        <h2>
          <ListChecks />
          Research to-do{" "}
          <small>
            {tasks.filter((t) => t.done).length} of {tasks.length} done
          </small>
        </h2>
        <form
          className="add-task"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const title = text(new FormData(form), "task");
            if (title)
              change.mutate(
                [...tasks, { id: randomUUID(), title, done: false }],
                { onSuccess: () => form.reset() },
              );
          }}
        >
          <input
            name="task"
            aria-label="New research task"
            placeholder="What do you need to find out?"
            maxLength={240}
            required
          />
          <button className="primary" disabled={change.isPending}>
            <Plus />
            Add task
          </button>
        </form>
        {change.error && <p role="alert">{change.error.message}</p>}
        {[false, true].map((done) => {
          const rows = tasks.filter((t) => done === t.done);
          return rows.length ? (
            <div key={String(done)} className="task-group">
              <h3>
                {done ? "Completed" : "Pending"} · {rows.length}
              </h3>
              {rows.map((t) => (
                <div className="section-head" key={t.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={t.done}
                      disabled={change.isPending}
                      onChange={() =>
                        change.mutate(
                          tasks.map((v) =>
                            v.id === t.id ? { ...v, done: !t.done } : v,
                          ),
                        )
                      }
                    />
                    <span>{t.title}</span>
                  </label>
                  <div className="actions">
                    <button
                      aria-label={"Rename " + t.title}
                      className="icon"
                      onClick={() => set(t)}
                    >
                      <Pencil />
                    </button>
                    <Remove
                      name={t.title}
                      remove={() => update(tasks.filter((v) => v.id !== t.id))}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : null;
        })}
        {edit && (
          <Sheet
            title="Rename task"
            close={() => set(undefined)}
            save={(f) =>
              update(
                tasks.map((v) =>
                  v.id === edit.id ? { ...v, title: text(f, "title") } : v,
                ),
              )
            }
          >
            <Field label="Task" name="title" initial={edit.title} required />
          </Sheet>
        )}
      </section>
      <aside>
        <h2>
          <History />
          Task history
        </h2>
        {history.error && <p role="alert">{history.error.message}</p>}
        {events?.map((e) => (
          <div className="research-item" key={e.id}>
            {e.summary}
            <small>{new Date(e.occurredAt).toLocaleString()}</small>
          </div>
        ))}
        {!events?.length && (
          <p className="quiet">
            Task changes will appear here. Completing a task leaves your
            findings and Idea status unchanged.
          </p>
        )}
      </aside>
    </div>
  );
}
