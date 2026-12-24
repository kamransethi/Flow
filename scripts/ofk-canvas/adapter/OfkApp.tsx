// Replaces upstream App.tsx: no Home, no share or GitHub routes, one document that the host owns.
import React, { lazy, Suspense, useEffect, useState } from "react";
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useParams,
} from "react-router-dom";
import { V2ErrorBoundary } from "@/opencanvas/presentation/v2/V2ErrorBoundary";
import { BrandLoader } from "@/opencanvas/presentation/v2/BrandLoader";
import { hostState, onHostMessage, startHost } from "./host";

const EditorPage = lazy(async () => ({
  default: (await import("@/opencanvas/presentation/v2/V2EditorPage"))
    .V2EditorPage,
}));
const PREFERENCES_KEY = "openflowkit-v2-preferences";

function applyTheme(theme: "light" | "dark"): void {
  try {
    const stored = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "{}");
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ ...stored, theme }));
  } catch {
    /* storage blocked: the app falls back to its own default */
  }
}

function EditorRoute({
  generation,
}: {
  readonly generation: number;
}): React.JSX.Element {
  return <EditorPage key={`${useParams().id}-${generation}`} />;
}

export default function App(): React.JSX.Element {
  const [generation, setGeneration] = useState(0);
  const [ready, setReady] = useState(hostState() !== null);
  const [error, setError] = useState("");
  useEffect(() => {
    const off = onHostMessage((message) => {
      if (message.type === "OFK_CANVAS_LOAD") {
        applyTheme(message.theme);
        setReady(true);
      }
      if (
        message.type === "OFK_CANVAS_LOAD" ||
        message.type === "OFK_CANVAS_REPLACE"
      )
        setGeneration((count) => count + 1);
    });
    startHost(setError);
    return off;
  }, []);
  if (error)
    return (
      <div role="alert" style={{ padding: 24 }}>
        {error}
      </div>
    );
  const id = hostState()?.document.id ?? "";
  if (!ready || !id) return <BrandLoader screen label="Opening the canvas" />;
  return (
    <HashRouter>
      <V2ErrorBoundary>
        <Suspense fallback={<BrandLoader screen label="Opening the canvas" />}>
          <Routes>
            <Route
              path="/d/:id"
              element={<EditorRoute generation={generation} />}
            />
            <Route path="*" element={<Navigate to={`/d/${id}`} replace />} />
          </Routes>
        </Suspense>
      </V2ErrorBoundary>
    </HashRouter>
  );
}
