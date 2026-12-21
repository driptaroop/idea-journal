import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { queries } from "../app/api";
import { TagEditor } from "../shared/tags";
import { IconPicker, Glyph } from "../shared/idea-icons";
import { DailyChart } from "../shared/daily-chart";
import { FileList, useFiles } from "../app/research/files";

function Fixture() {
  const [tags, setTags] = useState([[], ""]);
  const [icon, setIcon] = useState("book");
  const [period, setPeriod] = useState(7);
  const attachment = {
    id: "source",
    ideaId: "entry",
    filename: "old.png",
    mediaType: "image/png",
    findingId: "observation",
  };
  const idea = { id: "entry", attachments: [attachment] };
  const upload = useFiles(idea, "observation", false, [
    new File(["first"], "first.txt"),
  ]);
  const days = Array.from({ length: period }, (_, i) => ({
    date: new Date(2026, 0, i + 1),
    created: 0,
    edited: i === 1 ? 1 : 0,
    deleted: i === 2 ? 2 : 0,
  }));
  return (
    <>
      <TagEditor
        known={[
          "Design",
          "Design systems",
          "Web design",
          "Mobile",
          "Testing",
          "Work",
        ]}
        selected={tags[0]}
        query={tags[1]}
        onChange={(names, query) => setTags([names, query])}
      />
      <IconPicker value={icon} onChange={setIcon} />
      <div id="fallback">
        <Glyph idea={{ id: "unknown" }} />
      </div>
      <DailyChart days={days} period={period} setPeriod={setPeriod} />
      <DailyChart
        days={days.map((day) => ({ ...day, edited: 0, deleted: 0 }))}
        period={period}
        setPeriod={setPeriod}
      />
      {upload.picker}
      <FileList
        idea={idea}
        items={[
          attachment,
          {
            ...attachment,
            id: "paper",
            filename: "paper.pdf",
            mediaType: "application/pdf",
          },
        ]}
      />
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={queries}>
    <Fixture />
  </QueryClientProvider>,
);
