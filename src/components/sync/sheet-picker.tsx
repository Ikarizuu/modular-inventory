"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { linkSpreadsheet, openPicker } from "@/app/(app)/settings/sheets-sync/actions";

type PickerResult = { action: string; docs?: { id: string }[] };
type PickerDialog = { setVisible(show: boolean): void; dispose(): void };
interface Builder {
  setAppId(id: string): Builder;
  setDeveloperKey(key: string): Builder;
  setOAuthToken(token: string): Builder;
  addView(view: string): Builder;
  setCallback(callback: (result: PickerResult) => void): Builder;
  build(): PickerDialog;
}
declare global {
  interface Window {
    gapi?: { load(name: string, options: { callback(): void; onerror(): void; timeout: number; ontimeout(): void }): void };
    google?: { picker: {
      PickerBuilder: new () => Builder;
      ViewId: { SPREADSHEETS: string };
      Action: { PICKED: string; CANCEL: string; ERROR: string };
    } };
  }
}

export function SheetPicker() {
  const dialog = useRef<PickerDialog | null>(null);
  useEffect(() => () => dialog.current?.dispose(), []);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  function unavailable() {
    setError("Google Picker could not load. Check your connection and refresh the page.");
    setProgress("");
  }

  async function choose() {
    setError("");
    setProgress("Opening Google Picker…");
    try {
      const session = await openPicker();
      if (!session.token) {
        setError(session.error ?? "Connect Google again.");
        setProgress("");
        return;
      }
      const picker = window.google?.picker;
      if (!picker) return unavailable();
      dialog.current = new picker.PickerBuilder().setAppId(session.project).setDeveloperKey(session.key)
        .setOAuthToken(session.token).addView(picker.ViewId.SPREADSHEETS)
        .setCallback(async (result) => {
          if (result.action === picker.Action.ERROR) {
            unavailable();
          } else if (result.action === picker.Action.CANCEL) {
            setProgress("");
          } else if (result.action === picker.Action.PICKED) {
            setProgress("Checking edit access…");
            try {
              const response = await linkSpreadsheet(result.docs?.[0]?.id);
              if (response.error) setError(response.error);
            } catch {
              setError("Could not confirm the link. Refresh to check the connection.");
            } finally {
              setProgress("");
            }
          } else {
            return;
          }
          dialog.current?.dispose();
          dialog.current = null;
        }).build();
      dialog.current.setVisible(true);
    } catch {
      unavailable();
    }
  }

  return (
    <div className="space-y-3">
      <Script src="https://apis.google.com/js/api.js" onError={unavailable} onReady={() => {
        if (!window.gapi) return unavailable();
        window.gapi.load("picker", {
          callback: () => setReady(true), onerror: unavailable, timeout: 12000, ontimeout: unavailable,
        });
      }} />
      <p>Choose a Google spreadsheet you can edit. Selecting a file links it to this business.</p>
      <button type="button" disabled={!ready || !!progress} onClick={choose}
        className="min-h-11 w-full rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60 sm:w-auto">
        {progress || (ready || error ? "Choose spreadsheet" : "Loading Google Picker…")}
      </button>
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  );
}
