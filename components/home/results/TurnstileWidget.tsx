"use client";

import { useEffect, useRef, useState } from "react";
import { verificationAction } from "@/lib/results/contracts";

type Widget = {
  render: (element: HTMLElement, options: {
    sitekey: string; action: string; cData: string; size: "compact" | "normal";
    language: string; retry: "never"; "refresh-expired": "never";
    callback: (token: string) => void; "error-callback": () => boolean;
    "expired-callback": () => void; "timeout-callback": () => void;
  }) => string;
  remove: (id: string) => void;
};

const widget = () => (window as Window & { turnstile?: Widget }).turnstile;
let loading: Promise<Widget> | undefined;

function loadWidget(): Promise<Widget> {
  const existing = widget();
  if (existing) return Promise.resolve(existing);
  if (loading) return loading;
  loading = new Promise<Widget>((resolve, reject) => {
    const script = document.createElement("script");
    function fail() {
      clearTimeout(timeout);
      script.remove();
      reject(Error("Turnstile unavailable"));
    }
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      const api = widget();
      if (!api) return fail();
      clearTimeout(timeout);
      resolve(api);
    };
    const timeout = setTimeout(fail, 12_000);
    document.head.appendChild(script);
  }).catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export default function TurnstileWidget({ siteKey, challenge, onToken }: {
  siteKey: string; challenge: string; onToken: (token: string | null) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    let api: Widget | undefined;
    let id: string | undefined;
    function failed() {
      if (active) {
        onToken(null);
        setState("error");
      }
      return true;
    }
    loadWidget().then((loaded) => {
      if (!active || !element.current) return;
      api = loaded;
      id = api.render(element.current, {
        sitekey: siteKey, action: verificationAction, cData: challenge,
        size: element.current.clientWidth < 300 ? "compact" : "normal",
        language: "auto", retry: "never", "refresh-expired": "never",
        callback: (token) => { if (active) onToken(token); },
        "error-callback": failed, "expired-callback": failed, "timeout-callback": failed,
      });
      setState("ready");
    }).catch(failed);
    return () => {
      active = false;
      if (id !== undefined) api?.remove(id);
    };
  }, [retry, siteKey, challenge, onToken]);

  return (
    <div>
      {state === "loading" && <p role="status" className="text-sm text-slate-600">Loading security check…</p>}
      <div ref={element} className={state === "error" ? "hidden" : "min-w-0"} />
      {state === "error" && (
        <button type="button" className="min-h-11 font-bold text-blue-800 underline"
          onClick={() => { setState("loading"); setRetry(retry + 1); }}>
          Reload security check
        </button>
      )}
    </div>
  );
}
