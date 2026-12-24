// zod probes `new Function("")` to choose its compiled path; the probe is caught but still reports a CSP
// violation ("script-src eval") in a webview. jitless skips the probe.
import { z } from "zod";

z.config({ jitless: true });
