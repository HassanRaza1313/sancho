import { Check, Copy, MonitorSmartphone, X } from "lucide-react";
import { useRef, useState } from "react";
import * as api from "./api.ts";

/** Takes the traveller's chat and trips to their other device with a one-time link, so nobody needs an account. */
export function Handover({ className }: { className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [link, setLink] = useState("");
  const [minutes, setMinutes] = useState(0);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const open = async () => {
    setLink("");
    setError("");
    setCopied(false);
    dialog.current?.showModal();
    try {
      const made = await api.makeHandover();
      setMinutes(made.minutes);
      // After the #, so the code never reaches a server log or another site's referrer.
      setLink(`${location.origin}${location.pathname}#join=${made.code}`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const send = async () => {
    if (navigator.canShare?.({ url: link })) return navigator.share({ url: link }).catch(() => {});
    await navigator.clipboard?.writeText(link);
    setCopied(true);
  };

  return (
    <>
      <button className={className ?? "link-button"} onClick={open}><MonitorSmartphone aria-hidden /> Use on another device</button>
      <dialog ref={dialog} className="sheet privacy" aria-labelledby="handover-title">
        <header className="sheet-head">
          <h2 id="handover-title">Carry on somewhere else</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current?.close()}><X aria-hidden /></button>
        </header>
        {error ? <p role="alert">{error}</p> : (
          <>
            <p>Open this link on your other phone or laptop. Your chat and every trip will be there, and you can change them from both.</p>
            <label className="handover">
              <span className="sr-only">Your one-time link</span>
              <input readOnly value={link || "Making your link…"} onFocus={(e) => e.target.select()} />
            </label>
            <button className="button button-sun" disabled={!link} onClick={send}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Link copied" : "Send link"}</button>
            <p className="choices-note">It works once{minutes ? `, for ${minutes} minutes` : ""}. Keep it to yourself: whoever opens it can change your trips. To show friends a trip, use "Send to your group" instead.</p>
          </>
        )}
      </dialog>
    </>
  );
}

/** Asked before joining, because a link from someone else would put this device inside their session. */
export function JoinPrompt({ code, onJoined, onCancel }: { code: string; onJoined: () => void; onCancel: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const join = async () => {
    setBusy(true);
    try {
      await api.joinHandover(code);
      onJoined();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <main className="join">
      <h1>Carry on with your trips here?</h1>
      <p>This device will share the chat and trips from the device that made the link. Only say yes if you made it yourself.</p>
      {error && <p role="alert">{error}</p>}
      <div className="plan-actions">
        {!error && <button className="button button-sun" disabled={busy} onClick={join}>Yes, they're mine</button>}
        <button className="button button-quiet" onClick={onCancel}>{error ? `Go to ${api.site.brand.name}` : "No thanks"}</button>
      </div>
    </main>
  );
}
