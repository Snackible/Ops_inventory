"use client";

import { useEffect, useState } from "react";

// Floating pill under the header when the device is offline, with the last time
// we were known-online. Renders nothing while online.
export default function OfflineBanner() {
  const [online, setOnline] = useState(true);
  const [lastSync, setLastSync] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      try {
        return localStorage.getItem("last-online");
      } catch {
        return null;
      }
    };
    const markOnline = () => {
      setOnline(true);
      const now = new Date().toISOString();
      try {
        localStorage.setItem("last-online", now);
      } catch {
        // ignore
      }
      setLastSync(now);
    };
    const markOffline = () => {
      setOnline(false);
      setLastSync(read());
    };
    if (navigator.onLine) markOnline();
    else markOffline();
    window.addEventListener("online", markOnline);
    window.addEventListener("offline", markOffline);
    return () => {
      window.removeEventListener("online", markOnline);
      window.removeEventListener("offline", markOffline);
    };
  }, []);

  if (online) return null;
  const time = lastSync
    ? new Date(lastSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;
  return (
    <div
      role="status"
      className="pointer-events-auto rounded-full bg-[var(--warn-soft-bg)] px-3 py-1 text-center text-xs font-medium text-[var(--warn)] shadow-[var(--shadow-md)]"
    >
      Offline — showing last synced data{time ? ` (${time})` : ""}.
    </div>
  );
}
