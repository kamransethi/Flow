/** Usage errors exit 2 (spec 247); command/IO/refusal errors exit 1. */
export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliUsageError";
  }
}
