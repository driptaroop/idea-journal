import { useState, useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  FileText,
  Check,
  Archive,
} from "lucide-react";
import { api, newKey, refresh, result, type Model } from "./api";
type Format = Model["ImportFile"]["format"];
type Choice = Model["Resolution"]["action"];
export function Download({ id }: { id?: string }) {
  const [format, set] = useState<Format>("zip");
  const download = useMutation({
    mutationFn: async () => {
      const data = await result(
        api.POST("/exports", {
          body: id ? { format: "markdown", ideaIds: [id] } : { format },
          parseAs: "blob",
        }),
      );
      const a = document.createElement("a");
      if (!(data instanceof Blob))
        throw Error("The download could not be opened.");
      a.href = URL.createObjectURL(data);
      a.download = id ? "idea-" + id + ".md" : "library." + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    },
  });
  return (
    <>
      {!id && (
        <label>
          Export format
          <select
            value={format}
            onChange={(e) => set(e.target.value as Format)}
          >
            <option value="zip">ZIP · Library and uploads</option>
            <option value="json">JSON · Library without file bytes</option>
            <option value="csv">CSV · Basic idea details</option>
          </select>
        </label>
      )}
      <button
        type="button"
        className="subtle"
        disabled={download.isPending}
        onClick={() => download.mutate()}
      >
        {id ? (
          <>
            <FileText />
            Export Markdown
          </>
        ) : (
          <>
            <ArrowDownToLine />
            Download {format.toUpperCase()}
          </>
        )}
      </button>
      {download.error && <p role="alert">{download.error.message}</p>}
    </>
  );
}
const names = {
  new: "New",
  existing: "Unchanged",
  invalid: "Invalid",
  conflict: "Conflict",
  missing_reference: "Missing reference",
};
export default function Transfer() {
  const [preview, set] = useState<Model["Preview"]>();
  const review = useRef<HTMLElement>(null);
  useEffect(() => {
    if (preview) review.current?.focus();
  }, [preview]);
  const [choices, choose] = useState<Record<string, Choice>>({});
  const [file, pick] = useState<File>();
  const [key, rekey] = useState(newKey);
  const inspect = useMutation({
    mutationFn: async () => {
      if (!file) throw Error("Choose a library export first.");
      const format = file.name.split(".").pop()?.toLowerCase() as Format;
      if (!["csv", "json", "zip"].includes(format))
        throw Error("Choose a ZIP, JSON or CSV file.");
      const form = new FormData();
      form.set("file", file);
      form.set("format", format);
      return result(
        api.POST("/imports", {
          params: { header: newKey() },
          body: { format, file: file.name },
          bodySerializer: () => form,
        }),
      );
    },
    onSuccess: (data) => {
      set(data);
      choose({});
      rekey(newKey());
    },
  });
  const commit = useMutation({
    mutationFn: () =>
      result(
        api.POST("/imports/{id}/commit", {
          params: { path: { id: preview!.id }, header: key },
          body: {
            resolutions: Object.entries(choices).map(([key, action]) => ({
              key,
              action,
            })),
          },
        }),
      ),
    onSuccess: () => {
      set(undefined);
      refresh();
    },
  });
  const pending =
    preview?.rows.filter((v) => v.outcome === "conflict" && !choices[v.key])
      .length ?? 0;
  const count = preview?.rows.filter(
    (v) =>
      v.outcome === "new" ||
      choices[v.key] === "copy" ||
      choices[v.key] === "update",
  ).length;
  return (
    <main className="live-page transfer">
      <div className="live-heading">
        <h1>Import and export</h1>
      </div>
      <div className="live-grid">
        <section>
          <h2>
            <ArrowUpFromLine />
            Import a library
          </h2>
          <p>
            Preview a ZIP, JSON or CSV file up to 128 MiB. Your account and
            tokens stay on this installation.
          </p>
          <form
            className="idea-form"
            onSubmit={(e) => {
              e.preventDefault();
              inspect.mutate();
            }}
          >
            <label>
              Library file
              <input
                required
                type="file"
                accept=".zip,.json,.csv"
                disabled={inspect.isPending || commit.isPending}
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  set(undefined);
                  commit.reset();
                  inspect.reset();
                }}
              />
            </label>
            <button
              className="primary"
              disabled={!file || inspect.isPending || commit.isPending}
            >
              {inspect.isPending ? "Checking…" : "Preview import"}
            </button>
          </form>
          {inspect.error && <p role="alert">{inspect.error.message}</p>}
          {commit.data && (
            <p role="status">
              <Check /> Imported {commit.data.created} new ·{" "}
              {commit.data.updated} updated · {commit.data.skipped} skipped
            </p>
          )}
        </section>
        <section className="idea-form">
          <h2>
            <Archive />
            Export your library
          </h2>
          <p>
            ZIP includes files, research, history and Trash. Open one idea to
            download its Markdown.
          </p>
          <Download />
        </section>
      </div>
      {preview && (
        <section tabIndex={-1} ref={review} className="import-preview">
          <h2>Import preview</h2>
          <p>
            Review by {new Date(preview.expiresAt).toLocaleTimeString()}.
            Unchanged, invalid and incomplete rows will be skipped.{" "}
            {file?.name.toLowerCase().endsWith(".csv")
              ? "CSV updates only the supplied basic details."
              : "Updating replaces the matching record, including its research."}
          </p>
          <div className="feed-head">
            {Object.entries(names).map(([k, label]) => {
              const n = preview.rows.filter((v) => v.outcome === k).length;
              return n ? (
                <span key={k} className="edit-count">
                  {n} {label}
                </span>
              ) : null;
            })}
          </div>
          {preview.rows.map((row) => (
            <article key={row.key} className="import-row">
              <div>
                <strong>{row.message || row.key}</strong>
                <small>
                  {row.resource} · {row.id}
                </small>
                {row.changedFields?.length ? (
                  <small>
                    Changed fields ·{" "}
                    {row.changedFields
                      .map((k) =>
                        k.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(),
                      )
                      .join(", ")}
                  </small>
                ) : null}
              </div>
              <span>{names[row.outcome]}</span>
              {row.outcome === "conflict" && (
                <select
                  aria-label={"Resolve " + row.message}
                  disabled={commit.isPending}
                  value={choices[row.key] ?? ""}
                  onChange={(e) =>
                    choose({ ...choices, [row.key]: e.target.value as Choice })
                  }
                >
                  <option value="" disabled>
                    Choose action
                  </option>
                  <option value="skip">Skip</option>
                  <option value="update">Update existing</option>
                  <option value="copy">Import a copy</option>
                </select>
              )}
            </article>
          ))}
          <div className="page-actions">
            <button
              className="primary"
              disabled={
                !!pending || inspect.isPending || commit.isPending || !count
              }
              onClick={() => commit.mutate()}
            >
              Import {count} {count === 1 ? "record" : "records"}
            </button>
            <button
              className="subtle"
              disabled={commit.isPending}
              onClick={() => set(undefined)}
            >
              Cancel
            </button>
            {pending > 0 && <small>Resolve {pending} before importing</small>}
          </div>
          {commit.error && <p role="alert">{commit.error.message}</p>}
        </section>
      )}
    </main>
  );
}
