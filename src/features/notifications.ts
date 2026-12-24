/**
 * Host toasts and modal confirmations. The implementation lives in
 * `src/core/notifications.ts` so `src/services/` can use it without inverting
 * the layers (lint:arch); features keep importing it from here.
 */
export * from "../core/notifications";
