import DefaultTheme from "vitepress/theme";
import type { Theme } from "vitepress";
import FluxHome from "./FluxHome.vue";
import DocsHome from "./DocsHome.vue";
import "./custom.css";

// Clicking a screenshot in the docs opens it full size in a lightbox.
function enableLightbox(): void {
  document.addEventListener("click", (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (!img.closest(".vp-doc") && !img.classList.contains("zoom")) return;
    const overlay = document.createElement("div");
    overlay.className = "fx-lightbox";
    const big = document.createElement("img");
    big.src = img.src;
    big.alt = img.alt;
    overlay.appendChild(big);
    const close = (): void => {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    overlay.addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    document.body.appendChild(overlay);
  });
}

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("FluxHome", FluxHome);
    app.component("DocsHome", DocsHome);
    if (typeof document !== "undefined") enableLightbox();
  },
} satisfies Theme;
