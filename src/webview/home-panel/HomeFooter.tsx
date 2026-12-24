/** HomeFooter.tsx — one status line; a click opens the Setup tab. */

import type { HomeFooter as HomeFooterModel } from "../../shared/payloads/homePayloads";
import { ToneDot } from "./HomeSection";

export function HomeFooter({
  footer,
  onOpenSetup,
}: {
  footer: HomeFooterModel;
  onOpenSetup: () => void;
}) {
  const text = [footer.text, ...footer.services].join(" · ");
  return (
    <button
      type="button"
      className="home-foot"
      data-tone={footer.tone}
      aria-label={`${text}. Open Setup`}
      title="Open Setup"
      onClick={onOpenSetup}
    >
      <ToneDot tone={footer.tone} />
      <span className="home-foot-text">{text}</span>
    </button>
  );
}
