import type { AffiliateIds, LinkTemplates } from "../shared/engine.ts";
import type { ChatEvent, Op, Trip } from "../shared/types.ts";

export type Loaded = { trip: Trip; canEdit: boolean; undoable: number };

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json", ...init.headers } : init?.headers,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? (navigator.onLine ? "That didn't work. Please try again." : "You're offline. Reconnect and try again."));
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const post = <T,>(url: string, body: unknown = {}) => json<T>(url, { method: "POST", body: JSON.stringify(body) });

export type SiteConfig = { live: boolean; brand: { name: string; accent: string | null }; affiliates: AffiliateIds; links: LinkTemplates; operatorView: boolean };

/** This deployment's name, colour and partner ids. Read once before the first render, so it never changes mid-session. */
export const site: SiteConfig = { live: false, brand: { name: "Sancho", accent: null }, affiliates: {}, links: {}, operatorView: false };

// On a static host such as GitHub Pages there is no server, so this fails and the app runs as a demo.
export const getStatus = async () => Object.assign(site, await json<SiteConfig>("api/status"));

export const getSession = () =>
  json<{ messages: { role: "user" | "agent"; text: string }[]; activeJob: string | null; tripId: string | null }>("api/session");

export const resetSession = () => post<void>("api/session/reset");
export const makeHandover = () => post<{ code: string; minutes: number }>("api/session/handover");
export const joinHandover = (code: string) => post<void>("api/session/join", { code });

export type AdminTrips = {
  workspace: string;
  trips: { id: string; title: string; destination: string; startDate: string; endDate: string; travellers: number; total: number; currency: string; booked: number; bookings: number }[];
};
export const getAdminTrips = (token: string) => json<AdminTrips>("api/admin/trips", { headers: { Authorization: `Bearer ${token}` } });

export const forgetMe = () => json<void>("api/session", { method: "DELETE" });

export async function getTrip(id: string): Promise<Loaded> {
  if (id !== "sample") return json<Loaded>(`api/trips/${encodeURIComponent(id)}`);
  // Loaded on demand, so most visitors never download the sample or its validation library.
  return { trip: (await import("../shared/sampleRoute.ts")).sampleRoute, canEdit: true, undoable: 0 };
}

export const applyChange = (id: string, op: Op | { undo: true }) => post<Loaded>(`api/trips/${id}/ops`, op);
export const copyTrip = (id: string) => post<{ id: string }>(`api/trips/${id}/copy`);
export const deleteTrip = (id: string) => json<void>(`api/trips/${id}`, { method: "DELETE" });
export const findAlternatives = (id: string, dayId: string, itemId: string, request: string) =>
  post<Loaded>(`api/trips/${id}/alternatives`, { dayId, itemId, request });

export const getVersions = (id: string) => json<{ trips: Trip[] }>(`api/trips/${encodeURIComponent(id)}/versions`);
export const tryIdea = (id: string, wish: string) => post<{ jobId: string }>(`api/trips/${id}/versions`, { wish });
export const promote = (id: string, versionId: string) => post<Loaded>(`api/trips/${id}/promote`, { versionId });

export const sendMessage = (message: string, tripId?: string) => post<{ jobId: string }>("api/messages", { message, tripId });

/**
 * Follows a background job. EventSource reconnects by itself and resumes where it left off,
 * so locking a phone mid-plan loses nothing.
 */
export function followJob(jobId: string, onEvent: (event: ChatEvent) => void, onLost: () => void) {
  const source = new EventSource(`api/jobs/${jobId}/events`);
  source.onmessage = (message) => {
    const event = JSON.parse(message.data) as ChatEvent;
    onEvent(event);
    if (event.type === "done") source.close();
  };
  source.onerror = () => {
    if (source.readyState === EventSource.CLOSED) onLost(); // the server refused the stream, so it won't come back
  };
  return () => source.close();
}
