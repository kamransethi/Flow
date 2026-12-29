/** Shared section frame and tone dot for the Flow Home column. */

import type { ReactNode } from "react";
import type { HomeTone } from "../../shared/payloads/homePayloads";

export function HomeSection({
  id,
  title,
  trailing,
  children,
}: {
  id?: string;
  title: string;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="home-section" aria-label={title}>
      <div className="home-label-row">
        <h3 className="home-label">{title}</h3>
        {trailing ? <div className="home-label-actions">{trailing}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function ToneDot({ tone = "muted" }: { tone?: HomeTone }) {
  return <span className="home-tone-dot" data-tone={tone} aria-hidden="true" />;
}
