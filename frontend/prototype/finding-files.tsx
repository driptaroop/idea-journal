import { useRef, useState } from "react";
import { Download, FileText, Paperclip, X, ZoomIn } from "lucide-react";
import { Modal } from "./modal";
import type { FindingFile } from "./data";
import { useFileUrl } from "./uploads";
import "./finding-files.css";

function sizeLabel(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return Math.ceil(bytes / 1024) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

type Edit = { remove: () => void; caption: (value: string) => void };
function FileRow({ file, edit }: { file: FindingFile; edit?: Edit }) {
  const [expanded, expand] = useState(false);
  const url = useFileUrl(file.id, file.preview);
  const canPreview = url && file.preview !== "none";
  const download = url && (
    <a
      href={url}
      download={file.name}
      className="file-download"
      aria-label={"Download " + file.name}
      title="Download"
    >
      <Download />
    </a>
  );
  return (
    <div className="finding-file">
      {canPreview ? (
        <button
          type="button"
          className="file-preview"
          aria-label={"Preview " + file.name}
          onClick={() => expand(true)}
        >
          {file.preview === "image" ? (
            <img src={url} alt={file.caption || file.name} />
          ) : (
            <FileText />
          )}
          <ZoomIn />
        </button>
      ) : (
        <span className="file-preview">
          <FileText />
        </span>
      )}
      <div className="file-info">
        <span>{file.name}</span>
        <small>
          {url === ""
            ? "File unavailable in this browser"
            : sizeLabel(file.bytes)}
        </small>
        {edit ? (
          <input
            aria-label={"Caption for " + file.name}
            placeholder="Add a caption"
            value={file.caption}
            onChange={(e) => edit.caption(e.target.value)}
          />
        ) : (
          file.caption && <p>{file.caption}</p>
        )}
      </div>
      {edit ? (
        <button
          className="icon"
          type="button"
          aria-label={"Remove " + file.name}
          title="Remove from finding"
          onClick={edit.remove}
        >
          <X />
        </button>
      ) : (
        download
      )}
      {expanded && canPreview && (
        <Modal wide title={file.name} close={() => expand(false)}>
          {file.preview === "image" ? (
            <img src={url} alt={file.caption || file.name} />
          ) : (
            <iframe className="pdf-preview" src={url} title={file.name} />
          )}
          <div className="between">
            <p>{file.caption}</p>
            {download}
          </div>
        </Modal>
      )}
    </div>
  );
}

export function FindingFiles({ files }: { files?: FindingFile[] }) {
  if (!files?.length) return null;
  return (
    <div className="finding-files">
      {files.map((file) => (
        <FileRow key={file.id} file={file} />
      ))}
    </div>
  );
}

export function FilePicker({
  files,
  add,
  change,
}: {
  files: FindingFile[];
  add: (files: File[]) => void;
  change: (files: FindingFile[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div className="finding-files">
      <input
        type="file"
        aria-label="Finding attachments"
        hidden
        multiple
        ref={input}
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <button
        className={"attach-files" + (over ? " dragging" : "")}
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(Array.from(e.dataTransfer.files));
        }}
      >
        <Paperclip />
        Attach images or files
      </button>
      {files.map((file) => (
        <FileRow
          key={file.id}
          file={file}
          edit={{
            remove: () => change(files.filter((item) => item.id !== file.id)),
            caption: (value) =>
              change(
                files.map((item) =>
                  item.id === file.id ? { ...file, caption: value } : item,
                ),
              ),
          }}
        />
      ))}
      {!!files.length && (
        <small>Save the finding to apply attachment changes.</small>
      )}
    </div>
  );
}
