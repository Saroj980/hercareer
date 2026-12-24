"use client";

import { useEffect } from "react";

export const CLIP_STORAGE_KEY = "hercareer-pending-clip";

export function ClipStash() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash || "";
    if (hash.startsWith("#clip=")) {
      try {
        sessionStorage.setItem(CLIP_STORAGE_KEY, hash);
      } catch {
        // Ignore storage quota / privacy mode errors
      }
      window.history.replaceState(
        {},
        "",
        window.location.pathname + window.location.search,
      );
    }
  }, []);
  return null;
}

