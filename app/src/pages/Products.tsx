import { useResource } from "../api/resource";
import { ResourceView } from "../components/States";

/**
 * Prodotti: elenco varianti reali. La ricerca è locale alla tabella,
 * così i filtri non si perdono cambiando schermata.
 */
export function Products({ connected, proxyOnline }: { connected: boolean; proxyOnline: boolean }) {
  const { state, refresh } = useResource(connected, [
    { path: "/D/api/v2/search/WEB_PRODUCT_VARIANT", query: "locale=it&page=0&size=50" },
  ]);

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Dati del tuo account</p>
        <h2>Prodotti</h2>
        <p className="muted">
          Varianti prodotto lette da MagicStore. Cerca per SKU, nome o barcode senza perdere il
          contesto quando cambi pagina.
        </p>
      </header>

      <ResourceView
        connected={connected}
        proxyOnline={proxyOnline}
        state={state}
        onRetry={refresh}
        emptyText="Nessuna variante prodotto disponibile su questo account."
      />
    </section>
  );
}
