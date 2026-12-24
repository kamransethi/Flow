/**
 * Shared CSP assertions for host-built webview HTML (spec 177): reads the
 * `<meta http-equiv="Content-Security-Policy">` content and canonicalizes it
 * (whitespace, directive and token order, nonce value) so characterization
 * tests compare capabilities rather than formatting.
 */

export function rawCsp(html: string): string {
  const m = /Content-Security-Policy"\s+content="([^"]+)"/.exec(html);
  if (!m) throw new Error("no CSP meta");
  return m[1].replace(/\s+/g, " ").trim();
}

/** Canonical directive list: tokens and directives sorted, nonce normalized. */
export function normalizeCsp(csp: string): string {
  return csp
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((directive) => {
      const [name, ...tokens] = directive.split(/\s+/);
      const normalized = tokens
        .map((t) => (t.startsWith("'nonce-") ? "'nonce-<nonce>'" : t))
        .sort()
        .join(" ");
      return normalized ? `${name} ${normalized}` : name;
    })
    .sort()
    .join("; ");
}

export function parseCsp(html: string): string {
  return normalizeCsp(rawCsp(html));
}

export function cspNonce(html: string): string {
  const m = /'nonce-([^']+)'/.exec(rawCsp(html));
  if (!m) throw new Error("no nonce in CSP");
  return m[1];
}
