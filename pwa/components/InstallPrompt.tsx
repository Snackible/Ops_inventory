"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

// Android/Chrome fire `beforeinstallprompt`; we capture it and show a button.
// iOS Safari gives no event, so we show a one-time "Add to Home Screen" hint.
type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari:
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}
function isIOS() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  // iOS Safari never fires an install event, so show the manual hint instead.
  const showIOSHint = useSyncExternalStore(
    () => () => {},
    () => isIOS() && !isStandalone(),
    () => false,
  );
  // Read once, up front. Safe for hydration: until an install event (or the iOS
  // hint) arrives this component renders nothing either way.
  const [dismissed, setDismissed] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem("pwa-install-dismissed") === "1";
    } catch {
      return false; // Storage blocked — just show the prompt this time.
    }
  });

  useEffect(() => {
    if (dismissed || isStandalone()) return; // dismissed, or already installed
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BIPEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, [dismissed]);

  function dismiss() {
    try {
      localStorage.setItem("pwa-install-dismissed", "1");
    } catch {
      // ignore
    }
    setDismissed(true);
  }

  if (dismissed) return null;
  if (!deferred && !showIOSHint) return null;

  return (
    <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-[736px] rounded-xl border border-[var(--panel-border-strong)] bg-[var(--panel-bg)] p-3 text-sm shadow-[var(--shadow-md)]">
      {deferred ? (
        <div className="flex items-center justify-between gap-3">
          <span>Install Ops Inventory for a faster, fullscreen app.</span>
          <div className="flex shrink-0 gap-2">
            <button className="btn btn-ghost px-2.5 py-1 text-xs" onClick={dismiss}>
              Not now
            </button>
            <button
              className="btn btn-primary px-2.5 py-1 text-xs"
              onClick={async () => {
                await deferred.prompt();
                setDeferred(null);
              }}
            >
              Install
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span>
            Install: tap the Share icon, then <b>Add to Home Screen</b>.
          </span>
          <button className="btn btn-ghost shrink-0 px-2.5 py-1 text-xs" onClick={dismiss}>
            Got it
          </button>
        </div>
      )}
    </div>
  );
}
