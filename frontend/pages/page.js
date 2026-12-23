import { dockerCopied } from "./measurement.js";

const menu = document.querySelector(".menu");
const nav = document.querySelector("#links");

function showMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  nav.classList.toggle("open", open);
}
menu.addEventListener("click", () => showMenu(!nav.classList.contains("open")));
nav.addEventListener("click", () => showMenu(false));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && nav.classList.contains("open")) {
    showMenu(false);
    menu.focus();
  }
});
function closeOutsideMenu(event) {
  if (!menu.contains(event.target) && !nav.contains(event.target))
    showMenu(false);
}
document.addEventListener("pointerdown", closeOutsideMenu);
document.addEventListener("focusin", closeOutsideMenu);
menu.classList.add("ready");

const notes = [
  [
    "“Which trails still have water in August?”",
    "A forum post gives you an idea for a map of water stops. You save the link under “Trail atlas.”",
  ],
  [
    "A map beats a list.",
    "Walkers chose the map over a list of water stops. You pin that finding to compare ideas later.",
  ],
  [
    "Try one trail first.",
    "You shortlist Trail atlas. Before mapping the park, you’ll test one route on your next hike.",
  ],
];
const markers = document.querySelector(".markers");
const pins = [...markers.querySelectorAll(".pin")];
const note = document.querySelector(".note");
const next = note.querySelector(".next");
let origin;
let current;

function openNote(index) {
  current = index;
  note.querySelector("small span").textContent = index + 1 + "/" + notes.length;
  note.querySelector("h2").textContent = notes[index][0];
  note.querySelector("p").textContent = notes[index][1];
  next.querySelector("span").textContent =
    pins[index + 1]?.getAttribute("aria-label") ?? "Back to the trail";
  note.dataset.step = index;
  note.hidden = false;
  note.scrollTop = 0;
  if (index === 0 || !note.contains(document.activeElement))
    note.querySelector(".close").focus();
}

function dismissNote() {
  note.hidden = true;
  markers.hidden = false;
  origin.setAttribute("aria-expanded", "false");
  origin.focus({ preventScroll: true });
}
markers.querySelectorAll("button").forEach((button) => {
  button.addEventListener("click", () => {
    origin = button;
    button.setAttribute("aria-expanded", "true");
    markers.hidden = true;
    openNote(Math.max(0, pins.indexOf(button)));
  });
});
next.addEventListener("click", () =>
  current + 1 < notes.length ? openNote(current + 1) : dismissNote(),
);
note.querySelector(".close").addEventListener("click", dismissNote);
note.addEventListener("keydown", (event) => {
  if (event.key === "Escape") dismissNote();
});
markers.hidden = false;

// Keep the tour and both installation methods readable if the script fails to load.
function selectPanel(group) {
  const buttons = group.querySelectorAll("button");
  function select(chosen) {
    for (const button of buttons) {
      const active = button === chosen;
      button.setAttribute("aria-pressed", String(active));
      document.getElementById(button.getAttribute("aria-controls")).hidden =
        !active;
    }
  }
  for (const button of buttons) {
    button.disabled = false;
    button.addEventListener("click", () => select(button));
  }
  select(buttons[0]);
  group.hidden = false;
}
selectPanel(document.querySelector(".steps"));
selectPanel(document.querySelector(".choices"));

const dialog = document.querySelector("dialog");
const viewport = dialog.querySelector("div");
for (const button of document.querySelectorAll(".expand")) {
  button.hidden = false;
  button.addEventListener("click", () => {
    const preview = button.parentElement.querySelector("img");
    const image = new Image();
    image.src = preview.currentSrc || preview.src;
    image.alt = preview.alt;
    image.classList.toggle("wide", button.parentElement.id === "compare");
    viewport.replaceChildren(image);
    dialog.showModal();
    viewport.scrollTo(0, 0);
  });
}
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

const command = document.querySelector("pre code");
const copy = document.querySelector(".copy");
const label = copy.querySelector("span");
let reset;
copy.hidden = false;
copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(command.textContent);
    label.textContent = "Copied";
    dockerCopied();
  } catch {
    const range = document.createRange();
    range.selectNodeContents(command);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    label.textContent = "Command selected. Copy it manually.";
  }
  clearTimeout(reset);
  reset = setTimeout(() => {
    label.textContent = "Copy command";
  }, 3500);
});
