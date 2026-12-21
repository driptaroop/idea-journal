// Set the theme before paint, even if a previous local preference was damaged.
try {
  const pref = JSON.parse(localStorage.getItem("idea-journal-theme") || "null");
  if (["system", "light", "dark"].includes(pref))
    document.documentElement.dataset.theme = pref;
} catch {
  // The stylesheet follows the system setting.
}
