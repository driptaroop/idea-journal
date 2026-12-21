import { useResume } from "../drafts";
import { useEffect, useRef, useState } from "react";
import {
  Download,
  FileText,
  ImagePlus,
  Link2,
  Paperclip,
  Pencil,
  Star,
  X,
} from "lucide-react";
import { Modal } from "../../shared/modal";
import { api, result, newKey, type Idea, type Model } from "../api";
import {
  Action,
  Field,
  Remove,
  Sheet,
  editIdea,
  params,
  removeParams,
  text,
} from "./shared";

type Attachment = Model["Attachment"];
type Pending = { file: File; key: ReturnType<typeof newKey>; caption: string };
const content = (a: Attachment) =>
  "/api/v1/ideas/" + a.ideaId + "/attachments/" + a.id + "/content";
export const removeFile = (a: Attachment) =>
  result(
    api.DELETE("/ideas/{ideaId}/attachments/{id}", {
      params: removeParams(a.ideaId, a),
    }),
  );

function upload(
  ideaId: string,
  p: Pending,
  mockup: boolean,
  findingId?: string,
) {
  const form = new FormData();
  form.set("file", p.file);
  form.set("mockup", String(mockup));
  if (p.caption) form.set("caption", p.caption);
  if (findingId) form.set("findingId", findingId);
  return result(
    api.POST("/ideas/{ideaId}/attachments", {
      params: { path: { ideaId }, header: p.key },
      body: { file: p.file.name },
      bodySerializer: () => form,
    }),
  );
}

export function useFiles(
  idea: Idea,
  findingId?: string,
  mockup = false,
  dropped: File[] = [],
) {
  const initial = useResume()?.extra.files;
  const [pending, setPending] = useState<Pending[]>(
    () =>
      initial?.pending ??
      dropped.map((file) => ({ file, key: newKey(), caption: "" })),
  );
  const [removed, setRemoved] = useState<Attachment[]>(initial?.removed ?? []);
  const completed = useRef(new Set<string>());
  const existing = findingId
    ? idea.attachments.filter((a) => a.findingId === findingId)
    : [];
  const picker = (
    <div className="file-stage">
      <label>
        {mockup ? "Mockup images" : "Attach files"}
        <input
          type="file"
          multiple
          accept={
            mockup
              ? "image/png,image/jpeg,image/gif,image/webp,image/avif"
              : undefined
          }
          onChange={(e) => {
            const batch = Array.from(e.target.files ?? []).map((file) => ({
              file,
              key: newKey(),
              caption: "",
            }));
            setPending([...pending, ...batch]);
            e.target.value = "";
          }}
        />
      </label>
      <small>Up to 32 MiB per file.</small>
      {existing.map((a) => (
        <div key={a.id}>
          <span>{a.filename || a.url}</span>
          <button
            type="button"
            className="link"
            onClick={() =>
              setRemoved(
                removed.some((v) => v.id === a.id)
                  ? removed.filter((v) => v.id !== a.id)
                  : [...removed, a],
              )
            }
          >
            {removed.some((v) => v.id === a.id)
              ? "Undo removal"
              : "Remove on save"}
          </button>
        </div>
      ))}
      {!!removed.length && (
        <p>Saving will permanently delete {removed.length} attachment(s).</p>
      )}
      {pending.map((p, i) => (
        <div key={p.key["Idempotency-Key"]}>
          <label>
            {p.file.name}
            <input
              placeholder="Caption"
              value={p.caption}
              onChange={(e) =>
                setPending(
                  pending.map((item, j) =>
                    j === i ? { ...item, caption: e.target.value } : item,
                  ),
                )
              }
            />
          </label>
          <button
            type="button"
            aria-label={"Remove " + p.file.name}
            className="icon"
            onClick={() => setPending(pending.filter((_, j) => j !== i))}
          >
            <X />
          </button>
        </div>
      ))}
    </div>
  );
  async function save(id?: string) {
    for (const p of pending) {
      const key = p.key["Idempotency-Key"];
      if (!completed.current.has(key)) {
        await upload(idea.id, p, mockup, id);
        completed.current.add(key);
      }
    }
    for (const a of removed) {
      if (!completed.current.has(a.id)) {
        await removeFile(a);
        completed.current.add(a.id);
      }
    }
  }
  return {
    draft: { pending, removed },
    picker,
    save,
    first: pending[0]?.file.name,
    existing: existing.length > removed.length,
  };
}

// Downloads are always octet-stream. Only explicitly supported formats receive
// a typed preview URL, scoped to this component's lifetime.
function Preview({
  file,
  large = false,
}: {
  file: Attachment;
  large?: boolean;
}) {
  const [src, set] = useState("");
  const [failed, fail] = useState(false);
  useEffect(() => {
    let url = "";
    const controller = new AbortController();
    fetch(content(file), { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(new Blob([blob], { type: file.mediaType }));
        set(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id, file.mediaType]);
  if (failed) return <span>Preview unavailable</span>;
  if (!src) return <span>Loading…</span>;
  if (file.mediaType === "application/pdf")
    return <iframe className="pdf-preview" src={src} title={file.filename} />;
  return (
    <img
      className={large ? "large-preview" : "mock-preview"}
      alt={file.caption || file.filename}
      src={src}
    />
  );
}

function FileRow({ file: a, idea }: { file: Attachment; idea: Idea }) {
  const [open, set] = useState<"view" | "edit">();
  const name = a.filename || a.url || "File";
  const image = /^image\/(png|jpeg|gif|webp|avif)$/.test(a.mediaType ?? "");
  const preview = image || a.mediaType === "application/pdf";
  const cover = idea.coverAttachmentId === a.id;
  return (
    <div className="stored-file">
      {a.url ? (
        <a href={a.url} target="_blank" rel="noreferrer">
          <Link2 />
          {a.url}
        </a>
      ) : preview ? (
        <button className="preview-link" onClick={() => set("view")}>
          {image ? <Preview file={a} /> : <FileText />}
          {name}
        </button>
      ) : (
        <span>{name}</span>
      )}
      {a.caption && <p>{a.caption}</p>}
      <div className="actions">
        {a.mockup && (
          <Action
            run={() =>
              editIdea(idea, { coverAttachmentId: cover ? null : a.id })
            }
          >
            <Star />
            {cover ? "Remove cover" : "Set as cover"}
          </Action>
        )}
        {a.filename && (
          <a
            href={content(a)}
            download={a.filename}
            aria-label={"Download " + name}
          >
            <Download />
          </a>
        )}
        <button
          className="icon"
          aria-label={"Edit " + name}
          onClick={() => set("edit")}
        >
          <Pencil />
        </button>
        <Remove name={name} remove={() => removeFile(a)} />
      </div>
      {open === "view" && (
        <Modal wide title={name} close={() => set(undefined)}>
          <Preview file={a} large />
          {a.caption && <p>{a.caption}</p>}
        </Modal>
      )}
      {open === "edit" && (
        <Sheet
          title="Edit attachment"
          close={() => set(undefined)}
          save={(f) =>
            result(
              api.PATCH("/ideas/{ideaId}/attachments/{id}", {
                params: params(idea.id, a),
                body: { caption: text(f, "caption"), mockup: f.has("mockup") },
              }),
            )
          }
        >
          <Field label="Caption" name="caption" initial={a.caption} />
          {image && !a.findingId && (
            <label>
              <input type="checkbox" name="mockup" defaultChecked={a.mockup} />
              Concept mockup
            </label>
          )}
        </Sheet>
      )}
    </div>
  );
}

export function FileList({ idea, items }: { idea: Idea; items: Attachment[] }) {
  return (
    <div className="file-list">
      {items.map((a) => (
        <FileRow key={a.id} file={a} idea={idea} />
      ))}
    </div>
  );
}
function AddFiles({
  idea,
  mockup,
  dropped,
  close,
}: {
  idea: Idea;
  mockup: boolean;
  dropped?: File[];
  close: () => void;
}) {
  const files = useFiles(idea, undefined, mockup, dropped);
  return (
    <Sheet
      title={mockup ? "Add mockups" : "Attach files"}
      label="Upload"
      close={close}
      save={async () => {
        if (!files.first) throw Error("Choose at least one file.");
        await files.save();
      }}
    >
      {files.picker}
    </Sheet>
  );
}
export function Files({
  idea,
  gallery = false,
}: {
  idea: Idea;
  gallery?: boolean;
}) {
  const [dropped, drop] = useState<File[]>([]);
  const [over, highlight] = useState(false);
  const [mode, set] = useState<"mockup" | "files" | "link">();
  const close = () => {
    drop([]);
    set(undefined);
  };
  const [key, setKey] = useState(newKey);
  return (
    <div className="research-stack">
      <section
        className={over ? "reader-gallery dropping" : "reader-gallery"}
        onDragOver={(e) => {
          e.preventDefault();
          highlight(true);
        }}
        onDragLeave={() => highlight(false)}
        onDrop={(e) => {
          e.preventDefault();
          highlight(false);
          if (e.dataTransfer.files.length) {
            drop(Array.from(e.dataTransfer.files));
            set("mockup");
          }
        }}
      >
        <div className="section-head">
          <h2>
            <ImagePlus /> Mockups{" "}
            <small>{idea.attachments.filter((a) => a.mockup).length}</small>
          </h2>
          <button className="primary" onClick={() => set("mockup")}>
            <ImagePlus />
            Add mockup
          </button>
        </div>
        <FileList
          idea={idea}
          items={idea.attachments.filter((a) => a.mockup)}
        />
        {!idea.attachments.some((a) => a.mockup) && (
          <button className="drop-mockup" onClick={() => set("mockup")}>
            <ImagePlus />
            Drop images here or choose files
          </button>
        )}
      </section>
      {!gallery && (
        <section>
          <div className="section-head">
            <h2>Files and links</h2>
            <div className="actions">
              <button className="subtle" onClick={() => set("files")}>
                <Paperclip />
                Attach files
              </button>
              <button
                className="subtle"
                onClick={() => {
                  setKey(newKey());
                  set("link");
                }}
              >
                <Link2 />
                Add link
              </button>
            </div>
          </div>
          <FileList
            idea={idea}
            items={idea.attachments.filter((a) => !a.mockup && !a.findingId)}
          />
          <small>Finding attachments appear with their research.</small>
        </section>
      )}
      {mode === "link" ? (
        <Sheet
          title="Add link"
          close={close}
          save={(f) =>
            result(
              api.POST("/ideas/{ideaId}/attachments/links", {
                params: { path: { ideaId: idea.id }, header: key },
                body: { url: text(f, "url"), caption: text(f, "caption") },
              }),
            )
          }
        >
          <Field label="URL" type="url" required name="url" />
          <Field label="Caption" name="caption" />
        </Sheet>
      ) : (
        mode && (
          <AddFiles
            dropped={dropped}
            idea={idea}
            mockup={mode === "mockup"}
            close={close}
          />
        )
      )}
    </div>
  );
}
