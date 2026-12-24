import * as fs from "fs";
import * as path from "path";
import { isRecord } from "./launch";

const RECORD = isRecord();
const MARKER_DIR = path.join(process.cwd(), "test-output", "e2e", "markers");
const LAUNCH_TIME_FILE = path.join(MARKER_DIR, "_launch_time.json");

export function startRecordPhase(specName: string): void {
  if (!RECORD) return;
  fs.mkdirSync(MARKER_DIR, { recursive: true });

  let launchTime = Date.now();
  try {
    const raw = fs.readFileSync(LAUNCH_TIME_FILE, "utf8");
    launchTime = JSON.parse(raw).launchTime ?? launchTime;
  } catch {
    // No launch time file — fall back to now (offset will be ~0)
  }

  fs.writeFileSync(
    path.join(MARKER_DIR, `${specName}.json`),
    JSON.stringify({ launchTime, startTime: Date.now() }),
  );
}

export async function recordStep(ms = 300): Promise<void> {
  if (!RECORD) return;
  await new Promise((r) => setTimeout(r, ms));
}

export { RECORD };
