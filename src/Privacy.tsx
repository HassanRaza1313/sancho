import { ShieldCheck, X } from "lucide-react";
import { useRef } from "react";
import { site } from "./api.ts";

/** Plain-language privacy, one tap away, with a real "erase everything" control. */
export function Privacy({ onForget, className }: { onForget?: () => void; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className={className ?? "link-button"} onClick={() => dialog.current?.showModal()}>
        <ShieldCheck aria-hidden /> Privacy
      </button>
      <dialog ref={dialog} className="sheet privacy" aria-labelledby="privacy-title">
        <header className="sheet-head">
          <h2 id="privacy-title">Your privacy</h2>
          <button className="icon-button" aria-label="Close" onClick={() => dialog.current?.close()}><X aria-hidden /></button>
        </header>
        <ul className="notes">
          <li>No account, no email, no tracking and no ads. One private cookie lets me recognise you and your trips.</li>
          <li>Our chat and your trips are encrypted while stored. Chats are deleted after 30 days of quiet, and trips a month after they end.</li>
          <li>To plan, I share what you tell me with the services that do the work: Anthropic (planning), SerpApi (fares and hotels), Geoapify (maps), Open-Meteo (weather), Frankfurter (exchange rates), and Unsplash or Pexels (photos). Photos load straight from those sites.</li>
          <li>I never take payments. You book directly with each provider.</li>
          <li>Anyone with a trip's link can view it, but only you can change it.</li>
          {site.operatorView && <li>The people who run this copy of {site.brand.name} can see a list of trips: title, dates, number of people, cost and how much is booked. They never see our chat there.</li>}
        </ul>
        {onForget && (
          <button
            className="button button-danger"
            onClick={() => {
              dialog.current?.close();
              onForget();
            }}
          >
            Erase everything about me
          </button>
        )}
      </dialog>
    </>
  );
}
