// Jest mock for the uuid package.
// Provides a simple sequential ID generator for tests.
let counter = 0;
export function v4(): string {
  return `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;
}
export function v1(): string {
  return `00000001-0000-1000-8000-${String(++counter).padStart(12, "0")}`;
}
export default { v4, v1 };
