import { useState, type FormEvent } from "react";
import { money } from "../shared/engine.ts";
import { getAdminTrips, type AdminTrips } from "./api.ts";

const day = (date: string) => new Date(`${date}T00:00`).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });

/** For the people running this copy. The token stays in memory only, so closing the tab signs out. */
export function Admin() {
  const [token, setToken] = useState("");
  const [data, setData] = useState<AdminTrips | null>(null);
  const [error, setError] = useState("");

  const load = async (e?: FormEvent) => {
    e?.preventDefault();
    setError("");
    try {
      setData(await getAdminTrips(token));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (!data) {
    return (
      <main className="join">
        <h1>Trips on this server</h1>
        <p>Enter the operator token, the ADMIN_TOKEN in this server's settings.</p>
        <form className="admin-form" onSubmit={load}>
          <label htmlFor="token">Operator token</label>
          <input id="token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          {error && <p role="alert">{error}</p>}
          <button className="button button-sun" disabled={!token}>Show trips</button>
        </form>
      </main>
    );
  }

  return (
    <main className="admin">
      <header className="admin-head">
        <h1>{data.trips.length} {data.trips.length === 1 ? "trip" : "trips"} in {data.workspace}</h1>
        <button className="button button-quiet" onClick={() => load()}>Refresh</button>
      </header>
      {error && <p role="alert">{error}</p>}
      <p className="choices-note">The newest 200, ideas not included. Chats, diets and notes are never shown here.</p>
      {data.trips.length === 0 ? <p>Nobody has planned a trip yet.</p> : (
        <div className="admin-scroll" tabIndex={0} role="region" aria-label="Trips">
          <table>
            <thead><tr><th scope="col">Trip</th><th scope="col">Dates</th><th scope="col">People</th><th scope="col">Total</th><th scope="col">Booked</th></tr></thead>
            <tbody>
              {data.trips.map((t) => (
                <tr key={t.id}>
                  <th scope="row"><a href={`./?trip=${t.id}`} target="_blank" rel="noreferrer">{t.title}</a><small>{t.destination}</small></th>
                  <td>{day(t.startDate)} to {day(t.endDate)}</td>
                  <td>{t.travellers}</td>
                  <td>{money(t.total, t.currency)}</td>
                  <td>{t.booked} of {t.bookings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
