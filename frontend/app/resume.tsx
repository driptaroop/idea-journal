import "./research/research.css";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, result, type Idea, type Model } from "./api";
import { Editor } from "./editor";
import { ResumeContext, type Draft } from "./drafts";
import { FindingForm } from "./research/findings";
import { SectionForm } from "./research/sections";
import { EntryForm } from "./research/competition";
import { Measurement } from "./research/demand";
import { allPages } from "./research/shared";
import { Modal } from "../shared/modal";

export default function Resume({
  draft: d,
  close,
}: {
  draft: Draft;
  close: () => void;
}) {
  const [approved, allow] = useState<number>();
  const [copy, duplicate] = useState(false);
  const { data, error } = useQuery({
    queryKey: ["resume", d.key],
    refetchOnWindowFocus: false,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async () => {
      const idea = d.ideaId
        ? await result(
            api.GET("/ideas/{ideaId}", {
              params: { path: { ideaId: d.ideaId } },
            }),
          )
        : undefined;
      const alternatives =
        d.kind === "competition"
          ? await allPages<Model["Alternative"]>((page) =>
              result(
                api.GET("/alternatives", {
                  params: { query: { page, size: 100 } },
                }),
              ),
            )
          : [];
      return { idea, alternatives };
    },
  });
  if (!data)
    return (
      <Modal title="Resume draft" close={close}>
        <p>
          {error
            ? "Could not load the current record. Your local draft is still here."
            : "Checking for changes…"}
        </p>
        <pre className="draft-copy">{readable(d.values)}</pre>
      </Modal>
    );
  const { idea, alternatives } = data;
  const id = copy ? undefined : d.itemId;
  const current =
    d.kind === "idea" ? idea : idea?.[d.kind].find((v) => v.id === id);
  if (idea?.trashedAt)
    return (
      <Modal title="Idea in Trash" close={close}>
        <p>Restore the idea before resuming this draft.</p>
      </Modal>
    );
  if (
    id &&
    (!current ||
      (current.revision !== d.revision && current.revision !== approved))
  )
    return (
      <Modal title="Review changes" close={close}>
        <p role="alert">
          This record changed while you were editing. Your draft is still on
          this device.
        </p>
        <div className="conflict-values">
          <section>
            <h3>In the library</h3>
            <pre>{current ? readable(current) : "Removed"}</pre>
          </section>
          <section>
            <h3>Your draft</h3>
            <pre>
              {readable({
                ...d.values,
                source: d.extra.text,
                tags: d.extra.selected,
                files: d.extra.files?.pending.map((f) => f.file.name),
              })}
            </pre>
          </section>
        </div>
        <p>
          Review and edit your draft before saving. Saving replaces the fields
          shown in the editor.
        </p>
        <div className="page-actions">
          {current && (
            <button className="primary" onClick={() => allow(current.revision)}>
              Review my draft
            </button>
          )}
          {(d.kind === "idea" || d.kind === "findings") && (
            <button className="subtle" onClick={() => duplicate(true)}>
              Prepare a copy
            </button>
          )}
          <button className="link" onClick={close}>
            Keep for later
          </button>
        </div>
      </Modal>
    );
  const resumed = copy
    ? {
        ...d,
        itemId: undefined,
        ideaId: d.kind === "idea" ? undefined : d.ideaId,
        revision: undefined,
        extra: {
          ...d.extra,
          key: undefined,
          link: undefined,
          files: d.extra.files ? { ...d.extra.files, removed: [] } : undefined,
        },
      }
    : { ...d, revision: current?.revision };
  return (
    <ResumeContext.Provider value={resumed}>
      {d.kind === "idea" ? (
        <Editor idea={copy ? undefined : idea} close={close} />
      ) : (
        idea && (
          <ResearchDraft
            kind={d.kind}
            id={id}
            idea={idea}

            alternatives={alternatives}
            close={close}
          />
        )
      )}
    </ResumeContext.Provider>
  );
}
function readable(obj: object): string {
  const ignore = new Set([
    "id",
    "ideaId",
    "latestActivityId",
    "createdAt",
    "updatedAt",
    "lastWorkedAt",
    "edits30d",
    "unseen",
    "revision",
    "sections",
    "relationships",
    "observations",
    "competition",
    "findings",
    "attachments",
    "thumbnailPath",
    "tagIds",
    "sectionId",
    "coverAttachmentId",
  ]);
  function render(v: unknown): string {
    if (v == null) return "";
    if (Array.isArray(v)) return v.map(render).filter(Boolean).join(", ");
    if (typeof v === "object") return readable(v);
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return String(v);
  }
  return Object.entries(obj)
    .flatMap(([k, v]) => {
      if (ignore.has(k)) return [];
      const label =
        k[0].toUpperCase() +
        k.slice(1).replace(/[A-Z]/g, (c) => " " + c.toLowerCase());
      const text = k === "actor" ? v.name : render(v);
      return text ? [label + " — " + text] : [];
    })
    .join("\n");
}
function ResearchDraft({
  kind,
  id,
  idea,
  alternatives,
  close,
}: {
  kind: string;
  id?: string;
  idea: Idea;

  alternatives: Model["Alternative"][];
  close: () => void;
}) {
  switch (kind) {
    case "findings":
      return (
        <FindingForm
          idea={idea}
          item={idea.findings.find((v) => v.id === id)}
          topic=""
          close={close}
        />
      );
    case "sections":
      return (
        <SectionForm
          idea={idea}
          item={idea.sections.find((v) => v.id === id)}

          close={close}
        />
      );
    case "observations":
      return (
        <Measurement
          idea={idea}
          item={idea.observations.find((v) => v.id === id)}
          close={close}
        />
      );
    default:
      return (
        <EntryForm
          idea={idea}
          item={idea.competition.find((v) => v.id === id)}
          available={alternatives}
          close={close}
        />
      );
  }
}
