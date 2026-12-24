# Debug — tour download stalls at "Downloading the feature tour…"

**Reported**: 2026-12-24 09:07:39, VS Code 1.151.1, Flow extension host, user ran **Open feature tour** (`flow.openFeatureTour`).

## Gap: observed vs expected

Flow output channel (`output_logging_20261224T090726/1-Flow.log`):

```text
2026-12-24 09:07:39.114 [info] feature-tour ── Open feature tour ──────────────────────────
2026-12-24 09:07:39.114 [info] feature-tour Downloading the feature tour…
```

Expected: the `main` archive downloads in about a second and the tour opens in a new window, or a failure after the 60 s deadline shows the **Retry** / **Open repository** notification. Observed: nothing else was ever logged (the output log file was not written again, the extension host kept running and logging until 09:12), no error notification appeared, no new window opened.

## Reproduction attempts (2026-12-24, same machine)

- Dev host launched through Playwright electron with fresh user data and `--extensionDevelopmentPath=C:\Apps\GitHub\Flow`; command palette → `Flow: Open feature tour`: `Downloading…` 09:19:47.182 → `Extracting…` 09:19:47.818, new `feature-tour` window opened. Works in a clean host.
- Probe extension in the same extension host (Node v24.22.3): `fetch(codeload)` HTTP 200 in ~1 s; stalled TCP connect (`https://10.255.255.1/`) aborted at 4003 ms; stalled response body (headers sent, body never ends) aborted at 4013 ms. VS Code patches global `fetch` in the extension host (`extensionHostProcess.js` → `@vscode/proxy-agent` `createFetchPatch`), so requests run through VS Code's proxy stack, not bare undici.
- The user's window had the regular extensions loaded (copilot-chat, volar, rainbow-csv, git, …) and the project `Luna-Book-Generator`; no `http.proxy` in user/workspace settings, no proxy env vars, no cached `feature-tour` folder under `globalStorage`, and `dist/extension.js` (built 07:58) contained the `AbortSignal.timeout(60_000)` code.

## Root-cause hypothesis

The download relied solely on `AbortSignal.timeout(60_000)` passed to the extension host's patched `fetch`. That signal is not a hard guarantee: when the proxy-resolution/connection path or `response.arrayBuffer()` never settles and ignores the abort, `openFeatureTour` awaits it forever — nothing after `Downloading…` runs, not the timeout, not the error toast with Retry. Why the signal did not fire in that window could not be reproduced; the in-process wall-clock race below closes the failure mode whether or not the signal fires.

## Fix

- Hard deadline enforced in-process: our own timer races the fetch + body read, aborts an `AbortController`, and rejects with a "Timed out after …" error even if the underlying request ignores the signal.
- Try `https://github.com/kamransethi/flow-feature-tour/archive/refs/heads/main.zip` first and `https://codeload.github.com/kamransethi/flow-feature-tour/zip/refs/heads/main` as fallback inside one 60 s budget (45 s reserved for the first host) so a proxy that blocks `codeload` still works.
- Log each attempt: host, HTTP status, downloaded size, timeout per host; the terminal error keeps the Retry / Open repository notification.
- At the time `curl` was rejected (it bypasses VS Code's proxy settings and adds a binary dependency per OS); revised after the second failure below. A zip on another server rejected for now: GitHub is already the tour's home and adds no new host to operate.

## Regression checks

`src/__tests__/features/featureTour.test.ts`:

- falls back to the `codeload` URL when the first archive URL fails;
- a fetch that never settles and ignores its abort signal rejects with a timeout, aborts the signal, and finishes within the deadline;
- a response whose body never finishes rejects with a timeout;
- `openFeatureTour` with a hanging fetch reaches the failure notification (Retry / Open repository) instead of hanging.

## Second failure — 2026-12-24 10:31:27 (build with the hard deadline)

The hard deadline worked — it just exposed that the download itself does not complete in the user's window:

```text
2026-12-24 10:31:27.810 [info] feature-tour Downloading the feature tour from github.com…
2026-12-24 10:32:12.815 [info] feature-tour ✗ github.com: Timed out after 45 s
2026-12-24 10:32:12.815 [info] feature-tour Downloading the feature tour from codeload.github.com…
2026-12-24 10:32:27.821 [info] feature-tour ✗ codeload.github.com: Timed out after 15 s
```

`window2` of `logs\20261224T103015` is an Extension Development Host (exthost pid 16800, `--inspect-brk=127.0.0.1:53617`, Flow loaded from `c:\Apps\GitHub\Flow\dist\extension.js`) on the `Nam-Patent` workspace. Neither host returned response headers (`Connected …` never logged). Checked on the same machine right after:

- `fetch` (Node undici) and `https.get` to both archive URLs: HTTP 200, 7,466,652 bytes in 0.5–1.6 s; `curl` 8 of 8 tries HTTP 200 in ~0.5 s; all GitHub A records answer.
- Fresh dev host via Playwright, with and without the user's extensions (`--disable-extensions` off) and with the extension host inspected (`--inspect-extensions` + debugger attached): command downloads with `(Node fetch)` and opens the tour in ~0.6 s.
- No `http.proxy`/`http.proxySupport` in user or workspace settings, no proxy env vars on the VS Code main or extension host processes, Windows proxy disabled, hosts file clean.
- The Copilot extension fetched its model list successfully in the same window two seconds before the command, so the network itself was up.

Conclusion: only VS Code's patched extension-host `fetch` (the one the download used until now) stalled in that window. `extensionHostProcess.js` replaces `globalThis.fetch` with `@vscode/proxy-agent`'s `createFetchPatch`, which first awaits a `$resolveProxy` RPC and then dials through undici; the original Node fetch is kept on `globalThis.__vscodeOriginalFetch`. The stall could not be reproduced in a fresh host, so the fix removes the dependency on that single stack.

## Fix (second pass)

- Transport ladder inside the same 60 s wall-clock deadline, each transport getting an equal share (20 s, split between the two hosts):
  1. **Node fetch** — `globalThis.__vscodeOriginalFetch`, the plain undici fetch VS Code saved before patching; skips the `$resolveProxy` RPC and proxy/certificate agent.
  2. **VS Code fetch** — the global `fetch` (proxy-aware; needed where a proxy is required).
  3. **curl** — OS `curl` writing to a temp file via `captureStdout`; outside every VS Code/Node network patch. Absent binary is logged and skipped.
- Every attempt logs transport, host, HTTP status, size, and failures include the error cause code, so a future failure shows which stack failed and why.
- Tests: unpatched Node fetch is preferred and the patched global fetch is not called; a stalled Node fetch falls through to VS Code fetch; all transports/hosts are tried and the last error is reported; the exact curl command verifies manually (HTTP 200, 7,466,652 bytes; HTTP 404 exits 22).
