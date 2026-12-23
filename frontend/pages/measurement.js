// Only the public product page may report events. Never collect the current URL,
// DOM contents, clipboard data or arbitrary referrer values.
const site = new URL("https://driptaroop.github.io/idea-journal/");
const website = "ab31baad-fde0-42ba-a02c-337b66813bae";
const reported = new Set();

function source() {
  if (!document.referrer) return;
  const host = new URL(document.referrer).hostname.replace(/^www\./, "");
  if (
    [
      "google.com",
      "bing.com",
      "github.com",
      "chatgpt.com",
      "perplexity.ai",
      "claude.ai",
      "gemini.google.com",
      "copilot.microsoft.com",
    ].includes(host)
  )
    return "https://" + host + "/";
}

function report(name) {
  if (reported.has(name)) return;
  reported.add(name);
  const payload = {
    website,
    hostname: site.hostname,
    url: site.pathname,
    referrer: source(),
    name,
  };
  fetch("https://gateway.umami.is/api/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    keepalive: true,
    body: JSON.stringify({ type: "event", payload }),
  }).catch(() => {
    // Network failures and blockers must never interfere with installation.
  });
}

const enabled =
  window.top === window &&
  location.origin === site.origin &&
  location.pathname === site.pathname &&
  navigator.doNotTrack !== "1" &&
  !navigator.globalPrivacyControl;

if (enabled) {
  report(); // A nameless event is a page view.
  for (const link of document.querySelectorAll('a[href="#install"]')) {
    link.addEventListener("click", () => report("install_opened"));
  }
  document
    .querySelector("#standalone a")
    .addEventListener("click", () => report("releases_opened"));
}

export function dockerCopied() {
  if (enabled) report("docker_copied");
}
