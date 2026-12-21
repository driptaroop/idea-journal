import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Modal } from "../shared/modal";
import { api, result, newKey, refresh, revision, type Model } from "./api";

type Tag = Model["Tag"];
type Props = {
  tags: Tag[];
  close: () => void;
  onRemove: (id: string, destination?: string) => void;
};

export function ManageTags({ tags, close, onRemove }: Props) {
  const [chosen, setChosen] = useState<Tag>();
  const [action, setAction] = useState("edit");
  const [key] = useState(newKey);
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const name = String(form.get("name") ?? "").trim();
      const color = String(form.get("color") ?? "") || undefined;
      if (!chosen) {
        await result(
          api.POST("/tags", { params: { header: key }, body: { name, color } }),
        );
        return;
      }
      const path = { id: chosen.id },
        header = revision(chosen.revision);
      if (action === "edit") {
        await result(
          api.PATCH("/tags/{id}", {
            params: { path, header },
            body: { name, color: color ?? null },
          }),
        );
        return;
      }
      const query = { confirm: "permanent" as const };
      if (action === "delete") {
        await result(
          api.DELETE("/tags/{id}", { params: { path, header, query } }),
        );
      } else {
        const dest = tags.find((t) => t.id === form.get("destination"));
        if (!dest) throw new Error("Choose a destination tag.");
        await result(
          api.POST("/tags/{id}/merge", {
            params: { path, header: { ...header, ...key }, query },
            body: {
              destinationId: dest.id,
              destinationRevision: dest.revision,
            },
          }),
        );
        onRemove(chosen.id, dest.id);
        return;
      }
      onRemove(chosen.id);
    },
    onSuccess: () => {
      refresh();
      close();
    },
  });
  return (
    <Modal title="Manage tags" close={close}>
      <form
        className="idea-form"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(new FormData(e.currentTarget));
        }}
      >
        <label>
          Tag
          <select
            value={chosen?.id ?? ""}
            onChange={(e) => {
              setChosen(tags.find((t) => t.id === e.target.value));
              setAction("edit");
              save.reset();
            }}
          >
            <option value="">Create a new tag</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.usageCount})
              </option>
            ))}
          </select>
        </label>
        {chosen && (
          <label>
            Action
            <select value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="edit">Edit</option>
              <option value="merge" disabled={tags.length < 2}>
                Merge into another tag
              </option>
              <option value="delete">Delete</option>
            </select>
          </label>
        )}
        {action === "edit" ? (
          <div className="idea-form" key={chosen?.id ?? "add"}>
            <label>
              Name
              <input
                name="name"
                required
                maxLength={240}
                defaultValue={chosen?.name}
              />
            </label>
            <label>
              Color (optional)
              <input
                name="color"
                placeholder="#326956"
                pattern="#[a-fA-F0-9]{6}"
                defaultValue={chosen?.color}
              />
            </label>
          </div>
        ) : (
          <>
            {action === "merge" && (
              <label>
                Destination
                <select name="destination" required>
                  {tags
                    .filter((t) => t.id !== chosen?.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <p>
              This will permanently {action === "delete" ? "remove" : "replace"}{" "}
              “{chosen?.name}” across {chosen?.usageCount} ideas. All ideas will
              be kept.
            </p>
          </>
        )}
        {save.error && <p role="alert">{save.error.message}</p>}
        <button
          type="submit"
          className={action === "edit" ? "primary" : "primary danger"}
          disabled={save.isPending}
        >
          {action === "edit"
            ? "Save tag"
            : action === "delete"
              ? "Permanently delete tag"
              : "Merge tags"}
        </button>
      </form>
    </Modal>
  );
}
