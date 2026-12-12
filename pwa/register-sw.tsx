"use client";

import { useEffect } from "react";

// Registers /sw.js once the page has loaded. Renders nothing.
// Production only: in `next dev` chunk URLs are not content-hashed, so a
// cache-first worker would serve stale code while you edit.
export default function RegisterSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const onLoad = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // A failed registration must never break the app — ignore.
      });
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad);
    return () => window.removeEventListener("load", onLoad);
  }, []);
  return null;
}
