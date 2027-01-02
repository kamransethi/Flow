/**
 * Pure helpers of the OpenFlowKit canvas editor (spec 174): the webview HTML
 * built from the bundled `index.html`, and the correlation of agent bridge
 * requests with the canvas's results.
 */
import type {
  OfkCanvasBridgeRequest,
  OfkCanvasBridgeResult,
} from "../shared/payloads/ofkCanvasPayloads";
import { FLOW_CHROME_COLORS } from "./flowChromeColors";
import {
  buildWebviewCsp,
  escapeAttr,
  webviewCspMeta,
  type WebviewCspOptions,
} from "./webviewShell";

/** How long an agent bridge request waits for the canvas's result. */
export const OFK_AGENT_REQUEST_TIMEOUT_MS = 30_000;

function canvasCspOptions(cspSource: string): WebviewCspOptions {
  return {
    scripts: [cspSource, "'wasm-unsafe-eval'"],
    styles: ["'unsafe-inline'"],
    images: ["data:", "blob:"],
    fonts: ["data:"],
    workers: [cspSource, "blob:"],
    connect: ["data:"],
    manifests: [],
  };
}

/** The CSP of the canvas webview. */
export function buildOpenflowCanvasCsp(
  cspSource: string,
  nonce?: string,
): string {
  return buildWebviewCsp(cspSource, {
    ...canvasCspOptions(cspSource),
    ...(nonce ? { nonce } : {}),
  });
}

/** Flow-owned chrome injected around the bundled OpenFlowKit canvas. */
export interface OpenflowCanvasChrome {
  nonce: string;
  title: string;
  theme: "light" | "dark";
  /** Show Apply to note for fence/linked canvas sessions. */
  showApply?: boolean;
}

const topbarCss = (): string => {
  const light = FLOW_CHROME_COLORS.light;
  const dark = FLOW_CHROME_COLORS.dark;
  return `
#flow-ofk-topbar{position:fixed;inset:0 0 auto;z-index:2147483000;height:46px;display:flex;align-items:center;gap:10px;padding:0 12px;box-sizing:border-box;background:Canvas;color:CanvasText;border-bottom:1px solid color-mix(in srgb,CanvasText 16%,transparent);font:12px/1.3 'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,Roboto,'Helvetica Neue',Arial,sans-serif;white-space:nowrap;--ofk-primary-bg:${light.primaryBg};--ofk-primary-hover:${light.primaryHover};--ofk-primary-fg:${light.primaryFg};--ofk-secondary-bg:${light.secondaryBg};--ofk-secondary-hover:${light.secondaryHover};--ofk-secondary-fg:${light.secondaryFg};--ofk-secondary-border:${light.secondaryBorder};--ofk-focus:${light.focus}}
#flow-ofk-topbar[data-theme="dark"]{--ofk-primary-bg:${dark.primaryBg};--ofk-primary-hover:${dark.primaryHover};--ofk-primary-fg:${dark.primaryFg};--ofk-secondary-bg:${dark.secondaryBg};--ofk-secondary-hover:${dark.secondaryHover};--ofk-secondary-fg:${dark.secondaryFg};--ofk-secondary-border:${dark.secondaryBorder};--ofk-focus:${dark.focus}}
body{padding-top:46px!important;box-sizing:border-box!important;height:100vh!important}
#root{height:100%!important;min-height:0!important}
#flow-ofk-topbar .ofk-mark{display:inline-grid;place-items:center;flex:none;width:26px;height:26px;border-radius:7px;background:color-mix(in srgb,AccentColor 16%,Canvas);color:AccentColor}
#flow-ofk-topbar .ofk-mark svg{width:16px;height:16px;display:block}
#flow-ofk-topbar .ofk-id{display:flex;flex-direction:column;gap:1px;min-width:0}
#flow-ofk-topbar .ofk-title{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis}
#flow-ofk-topbar .ofk-spacer{flex:1}
#flow-ofk-topbar .ofk-dirty{font-size:11px;color:color-mix(in srgb,CanvasText 60%,transparent);border:1px solid color-mix(in srgb,CanvasText 18%,transparent);border-radius:999px;padding:1px 7px}
#flow-ofk-topbar button{display:inline-flex;flex:none;align-items:center;justify-content:center;box-sizing:border-box;height:24px;gap:6px;padding:0 8px;border-radius:4px;border:1px solid transparent;background:transparent;color:CanvasText;font:inherit;font-size:12px;font-weight:500;line-height:1;cursor:pointer;transition:background-color 100ms cubic-bezier(0.2,0,0,1),border-color 100ms cubic-bezier(0.2,0,0,1),color 100ms cubic-bezier(0.2,0,0,1)}
#flow-ofk-topbar button.secondary{border-color:var(--ofk-secondary-border);background:var(--ofk-secondary-bg);color:var(--ofk-secondary-fg)}
#flow-ofk-topbar button.secondary:hover{background:var(--ofk-secondary-hover)}
#flow-ofk-topbar button.primary{border-color:transparent;background:var(--ofk-primary-bg);color:var(--ofk-primary-fg);padding:0 12px 0 8px;font-weight:600}
#flow-ofk-topbar button.primary:hover,#flow-ofk-topbar button.primary:active{background:var(--ofk-primary-hover)}
#flow-ofk-topbar button:focus-visible{outline:2px solid var(--ofk-focus);outline-offset:1px}
#flow-ofk-topbar .ui-icon{display:inline-flex;flex:none;align-items:center;justify-content:center;line-height:1}
#flow-ofk-topbar .ui-icon-14{width:14px;height:14px}
#flow-ofk-topbar .ui-button-label{display:inline-flex;align-items:center}
`;
};
const TOPBAR_CSS = topbarCss();

const APPLY_ICON =
  '<svg class="phosphor-icon codicon codicon-check ui-icon ui-icon-14" width="14" height="14" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false"><path d="M232,56V200a16,16,0,0,1-16,16H40a16,16,0,0,1-16-16V56A16,16,0,0,1,40,40H216A16,16,0,0,1,232,56Z" opacity="0.2"/><path d="M205.66,85.66l-96,96a8,8,0,0,1-11.32,0l-40-40a8,8,0,0,1,11.32-11.32L104,164.69l90.34-90.35a8,8,0,0,1,11.32,11.32Z"/></svg>';

function chromeMarkup(o: OpenflowCanvasChrome): string {
  const theme = o.theme === "dark" ? "dark" : "light";
  return `<div id="flow-ofk-topbar" data-theme="${theme}" role="region" aria-label="OpenFlowKit canvas top bar">
<span class="ofk-mark" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none"><path d="M2 5h6.5a3 3 0 0 1 0 6H5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M10 2.5 13.5 5 10 7.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
<span class="ofk-id"><span class="ofk-title">${escapeAttr(o.title)}</span></span>
<span class="ofk-dirty" id="flow-ofk-dirty" role="status" aria-live="polite" hidden>Unsaved</span>
<span class="ofk-spacer"></span>
<button id="flow-ofk-export" type="button" class="ui-button ui-button-secondary ui-button-sm secondary">Export</button>
${o.showApply ? `<button id="flow-ofk-apply" type="button" class="ui-button ui-button-secondary ui-button-sm secondary">${APPLY_ICON}<span class="ui-button-label">Apply to note</span></button>` : ""}
<button id="flow-ofk-save" type="button" class="ui-button ui-button-primary ui-button-sm primary">Save</button>
</div>`;
}

function chromeScript(o: OpenflowCanvasChrome): string {
  const theme = o.theme === "dark" ? "dark" : "light";
  return `<script nonce="${escapeAttr(o.nonce)}">(function(){
var api=null,latest="";
var original=typeof window.acquireVsCodeApi==="function"?window.acquireVsCodeApi:null;
function wrap(){
  window.acquireVsCodeApi=function(){
    if(!api){
      api=original?original.apply(window,arguments):{postMessage:function(){}};
      if(api&&typeof api["postMessage"]==="function"){
        var post=api["postMessage"].bind(api);
        api["postMessage"]=function(message){
          if(message&&message.type==="OFK_CANVAS_CHANGED") setDirty(true);
          return post(message);
        };
      }
    }
    return api;
  };
}
if(original) wrap();
window.__flowOfkSend=function(message){
  if(!api&&original){ wrap(); window.acquireVsCodeApi(); }
  if(api) api["postMessage"](message);
};
var theme=${JSON.stringify(theme)};
function applyTheme(next){
  var t=(next==="dark"||next==="evening")?"dark":"light";
  document.documentElement.style.colorScheme=t;
  var bar=document.getElementById("flow-ofk-topbar");
  if(bar) bar.dataset.theme=t;
}
function setDirty(dirty){
  var chip=document.getElementById("flow-ofk-dirty");
  if(chip) chip.hidden=!dirty;
}
function save(){
  // Canvas edits flush to OFK_CANVAS_CHANGED on an 800ms debounce; ask it to
  // flush the pending edit first, then save the latest document.
  try { window.dispatchEvent(new Event("pagehide")); } catch(e) {}
  setTimeout(function(){ window.__flowOfkSend({type:"OFK_CANVAS_SAVE"}); }, 0);
}
applyTheme(theme);
window.addEventListener("message",function(e){
  var d=e&&e.data;
  if(!d) return;
  if(d.type==="FLOW_THEME_UPDATE") applyTheme(d.theme);
  if(d.type==="OFK_CANVAS_SAVED"||d.type==="OFK_CANVAS_LOAD"||d.type==="OFK_CANVAS_REPLACE") setDirty(false);
  if((d.type==="OFK_CANVAS_LOAD"||d.type==="OFK_CANVAS_REPLACE")&&typeof d.text==="string") latest=d.text;
});
window.addEventListener("keydown",function(e){
  if((e.metaKey||e.ctrlKey)&&!e.altKey&&String(e.key).toLowerCase()==="s"){
    e.preventDefault();
    save();
  }
},true);
document.addEventListener("DOMContentLoaded",function(){
  var apply=document.getElementById("flow-ofk-apply");
  if(apply) apply.addEventListener("click",function(){
    // Canvas edits flush to OFK_CANVAS_CHANGED on an 800ms debounce; ask it to
    // flush the pending edit first, then apply the latest document.
    try { window.dispatchEvent(new Event("pagehide")); } catch(e) {}
    setTimeout(function(){ window.__flowOfkSend({type:"OFK_CANVAS_APPLY_TO_NOTE"}); }, 0);
  });
  var saveBtn=document.getElementById("flow-ofk-save");
  if(saveBtn) saveBtn.addEventListener("click",save);
  var exp=document.getElementById("flow-ofk-export");
  if(exp) exp.addEventListener("click",function(){
    if(!latest) return;
    var blob=new Blob([latest],{type:"application/json"});
    var url=URL.createObjectURL(blob);
    var a=document.createElement("a");
    a.href=url;
    a.download=(document.getElementById("flow-ofk-topbar")?.querySelector(".ofk-title")?.textContent||"diagram").replace(/[^a-z0-9._-]+/gi,"-")+".openflow.json";
    a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); },1000);
  });
});
})();</script>`;
}

/**
 * The bundled `index.html` with a `<base>` (so its relative asset paths load
 * from `baseHref`, which must be the webview URI of dist/ofk-canvas) and the
 * CSP `<meta>` injected right after `<head>`. With `chrome`, Flow's flat top
 * bar is wrapped around the (otherwise untouched) library canvas.
 */
export function buildOpenflowCanvasHtml(
  indexHtml: string,
  baseHref: string,
  cspSource: string,
  chrome?: OpenflowCanvasChrome,
): string {
  const href = baseHref.endsWith("/") ? baseHref : `${baseHref}/`;
  const inject =
    `<base href="${escapeAttr(href)}">` +
    webviewCspMeta(
      cspSource,
      chrome
        ? { ...canvasCspOptions(cspSource), nonce: chrome.nonce }
        : canvasCspOptions(cspSource),
    );
  const headInject = chrome
    ? `${inject}<style>${TOPBAR_CSS}</style>${chromeScript(chrome)}`
    : inject;
  let out = /<head[^>]*>/i.test(indexHtml)
    ? indexHtml.replace(/<head[^>]*>/i, (head) => `${head}${headInject}`)
    : `${headInject}${indexHtml}`;
  if (chrome && /<body[^>]*>/i.test(out)) {
    out = out.replace(
      /<body[^>]*>/i,
      (body) => `${body}
${chromeMarkup(chrome)}`,
    );
  }
  return out;
}

interface Pending {
  readonly resolve: (result: OfkCanvasBridgeResult) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

/** Correlates agent requests with canvas results by `request.id`. */
export class AgentRequestBroker {
  private readonly pending = new Map<string, Pending>();

  /**
   * Posts `request` through `post` and resolves with the canvas's result. A
   * missing answer resolves (never rejects) with `{ ok: false, error }` after
   * `timeoutMs`, or at once when the post fails.
   */
  request(
    request: OfkCanvasBridgeRequest,
    post: (request: OfkCanvasBridgeRequest) => Thenable<boolean>,
    timeoutMs: number = OFK_AGENT_REQUEST_TIMEOUT_MS,
  ): Promise<OfkCanvasBridgeResult> {
    return new Promise((resolve) => {
      const settle = (result: OfkCanvasBridgeResult) => {
        const entry = this.pending.get(request.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        this.pending.delete(request.id);
        resolve(result);
      };
      const timer = setTimeout(
        () =>
          settle({
            id: request.id,
            ok: false,
            error: `The canvas did not answer within ${Math.round(timeoutMs / 1000)}s`,
          }),
        timeoutMs,
      );
      this.pending.set(request.id, { resolve, timer });
      Promise.resolve(post(request)).then(
        (delivered) => {
          if (!delivered) {
            settle({
              id: request.id,
              ok: false,
              error: "The canvas is closed",
            });
          }
        },
        () =>
          settle({ id: request.id, ok: false, error: "The canvas is closed" }),
      );
    });
  }

  /** Delivers a canvas result; false when no request is waiting for it. */
  resolve(result: OfkCanvasBridgeResult): boolean {
    const entry = this.pending.get(result.id);
    if (!entry) return false;
    clearTimeout(entry.timer);
    this.pending.delete(result.id);
    entry.resolve(result);
    return true;
  }

  /** Fails every waiting request (the canvas went away). */
  failAll(error: string): void {
    for (const [id, entry] of [...this.pending]) {
      clearTimeout(entry.timer);
      this.pending.delete(id);
      entry.resolve({ id, ok: false, error });
    }
  }
}
