import { useResume } from "../drafts";
import { useRef, useState } from "react";
import {
  CircleCheck,
  CircleHelp,
  CircleX,
  MinusCircle,
  Pin,
  PinOff,
  Plus,
  Pencil,
  FlaskConical,
} from "lucide-react";
import { api, result, newKey, type Idea, type Model } from "../api";
import { FileList, useFiles } from "./files";
import {
  Action,
  Copy,
  Field,
  Remove,
  Rich,
  Sheet,
  SourceFields,
  Sources,
  params,
  removeParams,
  sources,
  text,
  titleCase,
  type Close,
} from "./shared";
import { topics, Metrics, useMetrics, ExistingNote } from "./sections";

const marks = {
  supports: CircleCheck,
  contradicts: CircleX,
  neutral: MinusCircle,
  inconclusive: CircleHelp,
};
type Finding = Model["Finding"];
export function FindingForm({
  idea,
  item,
  topic,
  close,
}: Close & { idea: Idea; item?: Finding; topic: string }) {
  const resume = useResume();
  const metrics = useMetrics(item);
  const oldTopic = idea.sections.find(
    (s) => s.id === (item?.sectionId ?? resume?.values.sectionId?.[0]),
  );
  const files = useFiles(idea, item?.id);
  const [key] = useState(resume?.extra.key ?? newKey);
  const current = useRef(item);
  const [urlKey] = useState(resume?.extra.link ?? newKey);
  const linked = useRef(false);
  async function save(form: FormData) {
    const refs = sources(form);
    const content = text(form, "content");
    const link = text(form, "link");
    const name = text(form, "topic");
    const measurements = metrics.read(form);
    const title =
      text(form, "title") ||
      (!content ? measurements[0]?.label : undefined) ||
      (!content ? files.first?.slice(0, 240) : undefined);
    if (
      !title &&
      !content &&
      !refs.length &&
      !link &&
      !files.first &&
      !files.existing
    )
      throw Error("Add a finding, source or file.");
    const assessment = text(form, "assessment") as Model["Assessment"] | "";
    const sectionId =
      oldTopic && name === oldTopic.name && !item?.topic
        ? oldTopic.id
        : item?.topic
          ? item.sectionId
          : undefined;
    const topicName = sectionId && !item?.topic ? undefined : name || undefined;
    const observedOn = text(form, "observedOn");
    const common = {
      metrics: measurements,
      content,
      sources: refs,
      pinned: form.has("pinned"),
    };
    const saved = current.current;
    const finding = saved
      ? await result(
          api.PATCH("/ideas/{ideaId}/findings/{id}", {
            params: params(idea.id, saved),
            body: {
              ...common,
              title: title || null,
              assessment: assessment || null,
              sectionId: sectionId || null,
              topic: topicName || null,
              observedOn: observedOn || null,
            },
          }),
        )
      : await result(
          api.POST("/ideas/{ideaId}/findings", {
            params: { path: { ideaId: idea.id }, header: key },
            body: {
              ...common,
              title,
              assessment: assessment || undefined,
              sectionId,
              topic: topicName,
              observedOn: observedOn || undefined,
            },
          }),
        );
    current.current = finding;
    try {
      if (link && !linked.current) {
        await result(
          api.POST("/ideas/{ideaId}/attachments/links", {
            params: { path: { ideaId: idea.id }, header: urlKey },
            body: { url: link, findingId: finding.id },
          }),
        );
        linked.current = true;
      }
      await files.save(finding.id);
    } catch (error) {
      throw Error(
        "Finding saved. Some attachment changes are pending. " +
          (error as Error).message,
      );
    }
  }
  return (
    <Sheet
      draft={{
        kind: "findings",
        idea,
        item,
        extra: { key, link: urlKey, files: files.draft, metrics: metrics.rows },
      }}
      title={item ? "Edit finding" : "New finding"}
      close={close}
      label="Save finding"
      save={save}
    >
      <Field label="Title" name="title" initial={item?.title} />
      <Rich value={item?.content} label="Finding" />
      <div className="form-pair">
        <label>
          Assessment
          <select name="assessment" defaultValue={item?.assessment ?? ""}>
            <option value="">Unassessed</option>
            {Object.keys(marks).map((m) => (
              <option key={m} value={m}>
                {titleCase(m)}
              </option>
            ))}
          </select>
        </label>
        <Field
          label="Observed on"
          type="date"
          name="observedOn"
          initial={item?.observedOn}
        />
      </div>
      <label>
        Topic
        <input
          name="topic"
          list="finding-topics"
          maxLength={240}
          placeholder="Choose or type a topic"
          defaultValue={item?.topic ?? oldTopic?.name ?? topic}
        />
      </label>
      <datalist id="finding-topics">
        {[...new Set([...topicNames(idea), ...topics])].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {metrics.fields}
      <label>
        <input type="checkbox" name="pinned" defaultChecked={item?.pinned} />
        Pin finding
      </label>
      <SourceFields sources={item?.sources} />
      {files.picker}
      <Field label="Attach an external link" name="link" type="url" />
    </Sheet>
  );
}
function topicFor(idea: Idea, f: Finding) {
  return f.topic ?? idea.sections.find((s) => s.id === f.sectionId)?.name;
}
function topicNames(idea: Idea) {
  return [
    ...new Set([
      ...idea.sections.map((s) => s.name),
      ...idea.findings.flatMap((f) => (f.topic ? [f.topic] : [])),
    ]),
  ];
}
export function Findings({
  idea,
  inline = false,
}: {
  idea: Idea;
  inline?: boolean;
}) {
  const [edit, set] = useState<Finding | null>();
  const [topic, filter] = useState("");
  const names = topicNames(idea);
  const selected = names.includes(topic) ? topic : "";
  const notes = idea.sections.filter((s) => !selected || s.name === selected);
  const rows = idea.findings
    .filter((f) => !selected || topicFor(idea, f) === selected)
    .reverse()
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  return (
    <div className={inline ? "overview-findings" : "research-findings"}>
      <section>
        <div className="section-head">
          <h2>
            <FlaskConical />
            Findings
          </h2>
          <button className="primary" onClick={() => set(null)}>
            <Plus />
            Add finding
          </button>
        </div>
        {!!names.length && (
          <select
            aria-label="Filter by topic"
            value={selected}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All topics</option>
            {names.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        )}
        {!rows.length && !notes.length && (
          <p className="quiet">
            Record what you learned, cite a source and note whether it supports
            or contradicts this idea.
          </p>
        )}
        {rows.map((f) => {
          const Icon = f.assessment ? marks[f.assessment] : CircleHelp;
          const name = f.title || "Finding";
          return (
            <article
              className={"evidence " + f.assessment}
              key={f.id}
              id={"finding-" + f.id}
            >
              <div className="actions">
                <span
                  className={
                    "assessment " +
                    (f.assessment ? titleCase(f.assessment) : "Neutral")
                  }
                >
                  <Icon />
                  {f.assessment ? titleCase(f.assessment) : "Unassessed"}
                </span>
                <small>{topicFor(idea, f)}</small>
                {f.pinned && (
                  <span className="pinned">
                    <Pin />
                    Pinned
                  </span>
                )}
              </div>
              {f.title && <h3>{f.title}</h3>}
              <Copy value={f.content} />
              <Metrics metrics={f.metrics} />
              <Sources items={f.sources} />
              <FileList
                idea={idea}
                items={idea.attachments.filter((a) => a.findingId === f.id)}
              />
              <div className="section-head">
                <small>
                  {f.actor.name} · {f.observedOn || f.createdAt.slice(0, 10)}
                </small>
                <div className="actions">
                  <Action
                    label={(f.pinned ? "Unpin " : "Pin ") + name}
                    run={() =>
                      result(
                        api.PATCH("/ideas/{ideaId}/findings/{id}", {
                          params: params(idea.id, f),
                          body: { pinned: !f.pinned },
                        }),
                      )
                    }
                  >
                    {f.pinned ? <PinOff /> : <Pin />}
                  </Action>
                  <button className="subtle" onClick={() => set(f)}>
                    <Pencil />
                    Edit finding
                  </button>
                  <Remove
                    name={name}
                    remove={() =>
                      result(
                        api.DELETE("/ideas/{ideaId}/findings/{id}", {
                          params: removeParams(idea.id, f),
                        }),
                      )
                    }
                  />
                </div>
              </div>
            </article>
          );
        })}
        {notes.map((item) => (
          <ExistingNote key={item.id} item={item} idea={idea} />
        ))}
        {edit !== undefined && (
          <FindingForm
            idea={idea}
            item={edit ?? undefined}
            close={() => set(undefined)}
            topic={selected}
          />
        )}
      </section>
    </div>
  );
}
