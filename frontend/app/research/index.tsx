import { ImplementationTab } from "../../shared/implementation";
import { refresh } from "../api";
import { editIdea } from "./shared";
import { Evaluation } from "./evaluation";
import type { Idea } from "../api";
import { Findings } from "./findings";
import { Tasks } from "./tasks";
import { Demand } from "./demand";
import { Competition } from "./competition";
import { Files } from "./files";
import "./research.css";

export default function Research({
  idea,
  tab,
}: {
  idea: Idea;
  tab:
    | "implementation"
    | "overview"
    | "gallery"
    | "research"
    | "todo"
    | "competition"
    | "demand"
    | "files"
    | "evaluation";
}) {
  if (tab === "implementation")
    return (
      <ImplementationTab
        idea={idea}
        save={async (base, implementation) => {
          await editIdea(base, { implementation });
          refresh();
        }}
      />
    );
  if (tab === "gallery")
    return (
      <div className="research-workspace">
        <Files idea={idea} gallery />
      </div>
    );
  if (tab === "overview")
    return (
      <div className="research-workspace">
        <Findings idea={idea} inline />
      </div>
    );
  const Panel = {
    research: Findings,
    evaluation: Evaluation,
    todo: Tasks,
    competition: Competition,
    demand: Demand,
    files: Files,
  }[tab];
  return (
    <div className="research-workspace">
      <Panel key={idea.id} idea={idea} />
    </div>
  );
}
