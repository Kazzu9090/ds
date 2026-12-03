import type { ReactNode } from "react";
import type { ResourceState } from "../api/resource";
import { Icon } from "./Icon";
import { DataTable } from "./DataTable";

export function NotConnected({ proxyOnline = true }: { proxyOnline?: boolean }) {
  return (
    <div className="state-hero">
      <div className="state-art" aria-hidden="true">
        <span className="state-orb orb-mint" />
        <span className="state-orb orb-lilac" />
        <span className="state-orb orb-peach" />
        <Icon name="shield" size={30} />
      </div>
      <h3>Nessun dato: MagicStore non è collegato</h3>
      <p className="muted">
        Queste schermate leggono i dati reali del tuo account. Finché la sessione non è
        agganciata restano vuote, di proposito: niente numeri o righe inventate.
      </p>

      {proxyOnline ? (
        <ol className="steps state-steps">
          <li>Apri MagicStore in Chrome con l'estensione <b>MagicStore Observer</b> attiva</li>
          <li>Fai una qualsiasi azione (apri il magazzino, cerca un prodotto)</li>
          <li>La sessione viene agganciata da sola: torna qui e premi Aggiorna</li>
        </ol>
      ) : (
        <p className="state-offline">
          Il proxy locale non risponde. Avvia il progetto con <code>npm run dev</code> e ricarica
          questa pagina.
        </p>
      )}

      <div className="state-actions">
        <a className="btn btn-ink" href="#/impostazioni">
          Apri Impostazioni <Icon name="arrow" size={15} />
        </a>
      </div>
    </div>
  );
}

export function LoadingState() {
  return (
    <div className="data-card skeleton-card" aria-busy="true" aria-label="Caricamento dati">
      <div className="skeleton-bar" />
      {Array.from({ length: 6 }, (_, index) => (
        <div className="skeleton-row" key={index}>
          <span style={{ width: `${18 + ((index * 11) % 20)}%` }} />
          <span style={{ width: `${30 + ((index * 7) % 25)}%` }} />
          <span style={{ width: `${12 + ((index * 13) % 18)}%` }} />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  extra,
}: {
  message: string;
  onRetry: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="state-hero state-error">
      <div className="state-art small" aria-hidden="true">
        <Icon name="alert" size={26} />
      </div>
      <h3>Non riesco a caricare i dati</h3>
      <p className="muted">{message}</p>
      {extra}
      <div className="state-actions">
        <button className="btn btn-ink" onClick={onRetry}>
          Riprova <Icon name="arrow" size={15} />
        </button>
      </div>
    </div>
  );
}

interface ResourceViewProps {
  connected: boolean;
  proxyOnline: boolean;
  state: ResourceState;
  onRetry: () => void;
  emptyText?: string;
}

export function ResourceView({
  connected,
  proxyOnline,
  state,
  onRetry,
  emptyText,
}: ResourceViewProps) {
  if (!connected) return <NotConnected proxyOnline={proxyOnline} />;
  if ((state.phase === "loading" || state.phase === "idle") && !state.data) {
    return <LoadingState />;
  }
  if (state.phase === "error") {
    return <ErrorState message={state.message ?? "Riprova tra qualche istante."} onRetry={onRetry} />;
  }
  if (!state.data) {
    return <ErrorState message={state.message ?? "Nessun dato disponibile."} onRetry={onRetry} />;
  }
  return (
    <DataTable
      data={state.data}
      onRefresh={onRetry}
      refreshing={state.phase === "loading"}
      emptyText={emptyText}
    />
  );
}
