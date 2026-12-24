import OfficialFindAndReplace from "@tiptap/extension-find-and-replace";
import type { TipTapPlugin } from "../core/tipTapPlugin";

export const FindAndReplace = OfficialFindAndReplace.configure({
  // The editor owns its visual presentation in extensions/findAndReplace.css.
  injectCSS: false,
  // Keep search and the TOC match list synchronized within one transaction.
  searchDebounceMs: 0,
});

export const plugin: TipTapPlugin = {
  name: "findAndReplace",
  build(_ctx) {
    return FindAndReplace;
  },
};
