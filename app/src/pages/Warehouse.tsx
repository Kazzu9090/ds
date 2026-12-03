import { useResource } from "../api/resource";
import { ResourceView } from "../components/States";

/**
 * Magazzino: legge i magazzini logici reali dell'account.
 * Senza sessione la pagina resta vuota (nessun dato di esempio).
 */
export function Warehouse({ connected, proxyOnline }: { connected: boolean; proxyOnline: boolean }) {
  const { state, refresh } = useResource(connected, [
    { path: "/D/api/warehouse/logical", query: "locale=it" },
  ]);

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Dati del tuo account</p>
        <h2>Magazzino</h2>
        <p className="muted">
          I magazzini logici configurati su MagicStore. La tabella si popola solo con una sessione
          collegata.
        </p>
      </header>

      <ResourceView
        connected={connected}
        proxyOnline={proxyOnline}
        state={state}
        onRetry={refresh}
        emptyText="Nessun magazzino configurato su questo account."
      />
    </section>
  );
}
