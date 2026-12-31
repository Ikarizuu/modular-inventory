export const palettes = ["cherry", "coast", "iris", "lagoon"] as const;
export const modes = ["light", "dark", "system"] as const;
export const storageKey = "stocklist.appearance";

// Run before the first paint so a saved theme never flashes the default colors.
// The values interpolated into this script are application constants only.
export const appearanceScript = `(() => {
  const root = document.documentElement;
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const update = () => {
    root.dataset.theme = root.dataset.mode === "system"
      ? (dark.matches ? "dark" : "light") : root.dataset.mode;
  };
  try {
    const choice = JSON.parse(localStorage.getItem("${storageKey}") ?? localStorage.getItem("stockledger.appearance"));
    if (${JSON.stringify(palettes)}.includes(choice?.palette)) root.dataset.palette = choice.palette;
    if (${JSON.stringify(modes)}.includes(choice?.mode)) root.dataset.mode = choice.mode;
  } catch {}
  update();
  dark.addEventListener("change", update);
  new MutationObserver(update).observe(root, { attributeFilter: ["data-mode"] });
})();`;
