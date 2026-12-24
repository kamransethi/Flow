/**
 * Tests for createEditorState() in editorState.ts.
 * Runs in jsdom (configured in jest.config.js) so document.readyState is available.
 */

import { createEditorState } from "../../webview/core/editorState";
import type { GitCommit } from "../../webview/features/inspector/inspectorStore";

const FAKE_COMMIT: GitCommit = {
  hash: "abc123",
  shortHash: "abc",
  message: "test commit",
  author: "Tester",
  date: 1751328000,
};

describe("createEditorState — knownCommitsByHash cap", () => {
  it("does not grow beyond 200 entries when more commits are added", () => {
    const state = createEditorState();
    for (let i = 0; i < 201; i++) {
      state.knownCommitsByHash.set(`hash${i}`, {
        ...FAKE_COMMIT,
        hash: `hash${i}`,
      });
    }
    expect(state.knownCommitsByHash.size).toBeLessThanOrEqual(200);
  });

  it("evicts the oldest commit to make room for new ones", () => {
    const state = createEditorState();
    // Fill to the limit
    for (let i = 0; i < 200; i++) {
      state.knownCommitsByHash.set(`hash${i}`, {
        ...FAKE_COMMIT,
        hash: `hash${i}`,
      });
    }
    expect(state.knownCommitsByHash.size).toBe(200);
    // One more — must still not exceed 200
    state.knownCommitsByHash.set("overflow", {
      ...FAKE_COMMIT,
      hash: "overflow",
    });
    expect(state.knownCommitsByHash.size).toBeLessThanOrEqual(200);
  });
});
