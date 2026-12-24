import { createHash } from "crypto";

/** Lower-case hex SHA-256 of a buffer. */
export function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}
