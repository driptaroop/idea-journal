import { useEffect, useRef, useState } from "react";
import { clear, createStore, delMany, get, setMany } from "idb-keyval";
import { ImagePlus, Images, Trash2 } from "lucide-react";
import { Mock } from "./art";
import {
  sampleIds,
  newId,
  type Idea,
  type FindingFile,
  type UploadedMockup,
} from "./data";

const files = createStore("idea-journal-m0-mockups", "images");
export function deleteUpload(...ids: string[]) {
  return delMany(ids, files);
}
export function clearUploads() {
  return clear(files);
}
const supported = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
];

async function validate(file: File) {
  if (!supported.includes(file.type))
    throw Error("Choose a PNG, JPEG, GIF, AVIF or WebP image.");
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
  } catch {
    throw Error("Could not read " + file.name + ". Choose another image.");
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export async function saveFindingFiles(
  incoming: File[],
): Promise<FindingFile[]> {
  const entries: FindingFile[] = [];
  for (const file of incoming) {
    let preview: FindingFile["preview"] = "none";
    if (supported.includes(file.type)) {
      await validate(file);
      preview = "image";
    } else if (
      file.type === "application/pdf" &&
      (await file.slice(0, 5).text()) === "%PDF-"
    ) {
      preview = "pdf";
    }
    entries.push({
      id: newId(),
      name: file.name,
      caption: "",
      bytes: file.size,
      preview,
    });
  }
  await setMany(
    entries.map((entry, i) => [entry.id, incoming[i]]),
    files,
  );
  return entries;
}

export function useFileUrl(
  id: string,
  preview: FindingFile["preview"] = "image",
) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let active = true;
    let url: string | undefined;
    get<File>(id, files)
      .then((file) => {
        if (!active) return;
        if (file) {
          const content =
            preview === "image"
              ? file
              : file.slice(
                  0,
                  file.size,
                  preview === "pdf"
                    ? "application/pdf"
                    : "application/octet-stream",
                );
          url = URL.createObjectURL(content);
        }
        setSrc(url ?? "");
      })
      .catch(() => {
        if (active) setSrc("");
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, preview]);
  return src;
}

export function UploadedImage({
  id,
  caption,
}: {
  id: string;
  caption: string;
}) {
  const src = useFileUrl(id);
  if (src === undefined) return <small>Loading image…</small>;
  if (!src) return <small>Image unavailable in this browser</small>;
  return <img src={src} alt={caption} />;
}

type GalleryProps = {
  item: Idea;
  save: (files: UploadedMockup[]) => void;
  inspect: (index: number, image?: UploadedMockup, deleting?: boolean) => void;
};
export function Gallery({ item, save, inspect }: GalleryProps) {
  const input = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const samples = sampleIds(item);
  const uploads = item.uploads ?? [];
  const count = samples.length + uploads.length;
  async function add(list: FileList | null) {
    if (!list?.length || working) return;
    const incoming = Array.from(list);
    setWorking(true);
    setError("");
    try {
      for (const file of incoming) await validate(file);
      const entries = incoming.map((file) => ({
        id: newId(),
        name: file.name,
        caption: file.name,
      }));
      await setMany(
        entries.map((entry, i) => [entry.id, incoming[i]]),
        files,
      );
      try {
        if (!input.current) throw Error("Upload cancelled.");
        save(entries);
      } catch (err) {
        await delMany(
          entries.map((entry) => entry.id),
          files,
        );
        throw err;
      }
    } catch (err) {
      setError(
        err instanceof DOMException
          ? "Storage unavailable. Free up space and try again."
          : err instanceof Error
            ? err.message
            : "Could not save this mockup.",
      );
    } finally {
      if (input.current) input.current.value = "";
      setWorking(false);
    }
  }
  return (
    <section
      className={"gallery" + (dragging ? " drag-over" : "")}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void add(e.dataTransfer.files);
      }}
    >
      <div className="between">
        <h2>
          <Images />
          Mockups <small>{count}</small>
        </h2>
        <input
          type="file"
          aria-label="Upload mockups"
          multiple
          hidden
          ref={input}
          accept={supported.join(",")}
          onChange={(e) => void add(e.target.files)}
        />
        <button
          className="link"
          disabled={working}
          onClick={() => input.current?.click()}
        >
          <ImagePlus />
          {working ? "Saving…" : "Add mockup"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {count === 0 ? (
        <button
          className="drop-area"
          disabled={working}
          onClick={() => input.current?.click()}
        >
          <ImagePlus />
          Drop images here or choose files
        </button>
      ) : (
        <div className="mockups">
          {[...uploads, ...samples].map((mock, n) => {
            const image = typeof mock === "number" ? undefined : mock;
            const index = typeof mock === "number" ? mock : n;
            const name = image?.caption ?? "mockup " + (index + 1);
            return (
              <div key={image?.id ?? index} className="mock-entry">
                <button
                  onClick={() => inspect(index, image)}
                  aria-label={"Inspect " + name}
                >
                  {image ? (
                    <UploadedImage id={image.id} caption={name} />
                  ) : (
                    <Mock index={index} />
                  )}
                </button>
                <div>
                  <span>{name}</span>
                  <button
                    className="icon"
                    disabled={working}
                    title="Delete mockup"
                    aria-label={"Delete " + name}
                    onClick={() => inspect(index, image, true)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
