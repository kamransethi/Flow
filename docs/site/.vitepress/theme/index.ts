import DefaultTheme from "vitepress/theme";
import type { Theme } from "vitepress";
import FlowHome from "./FlowHome.vue";
import DocsHome from "./DocsHome.vue";
import DiagramToolsInstall from "./DiagramToolsInstall.vue";
import "./custom.css";

type GoatCounter = {
  count?: (options: { path: string; title?: string; event?: boolean }) => void;
};

declare global {
  interface Window {
    goatcounter?: GoatCounter;
  }
}

// Install clicks are only counted when the owner has configured GoatCounter;
// without the script window.goatcounter is undefined and this is a no-op.
function enableInstallEvents(): void {
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const el = target.closest<HTMLElement>("[data-goatcounter-event]");
    const name = el?.dataset.goatcounterEvent;
    if (!name) return;
    window.goatcounter?.count?.({
      path: `event:${name}`,
      title: name,
      event: true,
    });
  });
}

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
    app.component("FlowHome", FlowHome);
    app.component("DocsHome", DocsHome);
    app.component("DiagramToolsInstall", DiagramToolsInstall);
    if (typeof document !== "undefined") {
      enableLightbox();
      enableInstallEvents();
    }
  },
} satisfies Theme;
