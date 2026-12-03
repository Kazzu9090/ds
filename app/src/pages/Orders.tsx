import { useResource } from "../api/resource";
import { ResourceView } from "../components/States";

/**
 * Ordini: vendite reali dell'account. Prova prima il motore di ricerca,
 * poi l'elenco vendite classico, senza mostrare endpoint all'operatore.
 */
export function Orders({ connected, proxyOnline }: { connected: boolean; proxyOnline: boolean }) {
  const { state, refresh } = useResource(connected, [
    { path: "/D/api/v2/search/WEB_SALE", query: "locale=it&page=0&size=50" },
    { path: "/D/api/web/sale/", query: "locale=it" },
  ]);

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Dati del tuo account</p>
        <h2>Ordini</h2>
        <p className="muted">
          Vendite e ordini reali del tuo account. La tabella compare solo quando la sessione è
          collegata e MagicStore restituisce dei dati.
        </p>
      </header>

      <ResourceView
        connected={connected}
        proxyOnline={proxyOnline}
        state={state}
        onRetry={refresh}
        emptyText="Nessun ordine disponibile in questo periodo."
      />
    </section>
  );
}
