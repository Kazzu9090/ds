import { useCallback, useEffect, useMemo, useState } from "react";
import { forgetSession, fetchProxyHealth } from "../api/client";
import { fetchCollectorHealth, fetchSummary } from "../api/collector";
import type { CollectorHealth, ProxyHealth, Registry, Summary } from "../api/types";
import { formatBytes, MethodBadge } from "../components/Badges";
import { Icon } from "../components/Icon";

function formatDuration(ms: number): string {
  if (!ms) return "0";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${Math.round(seconds % 60)} s`;
}

function expiryText(expiresAt: number | null): string {
  if (!expiresAt) return "non dichiarata";
  const diff = expiresAt - Date.now();
  if (diff <= 0) return "scaduta";
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `tra ${minutes} min`;
  return `tra ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function tone(percent: number): string {
  if (percent >= 70) return "good";
  if (percent >= 30) return "mid";
  return "low";
}

/* Dati di esempio: servono solo ad esplorare l'interfaccia finché non ci sono eventi. */
function buildDemo(registry: Registry): Summary {
  const now = Date.now();
  const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
  const picks = registry.endpoints.filter((_, index) => index % 3 === 0).slice(0, 20);

  const endpoints = picks.map((endpoint, index) => {
    const calls = 4 + ((index * 7) % 38);
    const avgMs = 90 + ((index * 151) % 1200);
    return {
      ...endpoint,
      calls,
      errors: index % 7 === 0 ? 1 : 0,
      avgMs,
      maxMs: avgMs * 3,
      totalMs: avgMs * calls,
      reqBytes: 200 + index * 40,
      resBytes: 4000 + index * 12_000,
      firstTs: iso(240 - index),
      lastTs: iso(index),
      flows: ["ricerca prodotti"],
      category: endpoint.group,
      cataloged: true,
      confidence: "catalogo" as const,
    };
  });

  const groups = [...new Set(registry.endpoints.map((endpoint) => endpoint.group))];
  const categories = groups
    .map((group) => {
      const cataloged = registry.endpoints.filter((endpoint) => endpoint.group === group).length;
      const mapped = endpoints.filter((endpoint) => endpoint.group === group).length;
      return {
        name: group,
        cataloged,
        mapped,
        observed: mapped,
        observedMapped: mapped,
        unmapped: 0,
        percent: cataloged ? Math.round((mapped / cataloged) * 100) : 0,
      };
    })
    .filter((row) => row.cataloged > 0)
    .sort((a, b) => b.percent - a.percent);

  const totalMs = endpoints.reduce((sum, endpoint) => sum + endpoint.totalMs, 0);
  const totalBytes = endpoints.reduce((sum, endpoint) => sum + endpoint.resBytes, 0);
  const totalEvents = endpoints.reduce((sum, endpoint) => sum + endpoint.calls, 0);
  const mappedTotal = categories.reduce((sum, row) => sum + row.mapped, 0);

  return {
    days: 1,
    files: ["demo"],
    generatedAt: new Date().toISOString(),
    catalogVersion: `${registry.meta.version} (demo)`,
    totalEvents,
    totalMs,
    totalBytes,
    endpoints,
    flows: [
      {
        name: "ricerca prodotti",
        calls: totalEvents,
        totalMs,
        endpoints: endpoints.length,
        firstTs: iso(300),
        lastTs: iso(1),
      },
    ],
    hourly: Array.from({ length: 24 }, (_, hour) =>
      hour >= 8 && hour <= 18 ? Math.round(24 * Math.sin(((hour - 8) / 10) * Math.PI)) : 0
    ),
    coverage: {
      percent: Math.round((mappedTotal / registry.endpoints.length) * 100),
      catalogTotal: registry.endpoints.length,
      mappedTotal,
      observedTotal: endpoints.length,
      observedMapped: endpoints.length,
      newEndpoints: 0,
      categories,
    },
  };
}

export function Settings({ registry }: { registry: Registry }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [health, setHealth] = useState<CollectorHealth | null>(null);
  const [proxy, setProxy] = useState<ProxyHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [nextSummary, nextHealth] = await Promise.all([fetchSummary(1), fetchCollectorHealth()]);
      setSummary(nextSummary);
      setHealth(nextHealth);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setHealth(null);
    } finally {
      setRefreshing(false);
    }

    fetchProxyHealth()
      .then(setProxy)
      .catch(() => setProxy(null));
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  const disconnect = async () => {
    await forgetSession();
    setProxy(null);
    load();
  };

  const demoData = useMemo(() => (demo ? buildDemo(registry) : null), [demo, registry]);
  const view = demoData ?? summary;
  const unmapped = view?.endpoints.filter((endpoint) => !endpoint.cataloged).slice(0, 12) ?? [];

  return (
    <section>
      <header className="page-head">
        <p className="eyebrow">Sezione riservata</p>
        <h2>Impostazioni e avanzamento</h2>
        <p className="muted">
          Osservazione delle operazioni e percentuale di mappatura. Non serve durante il lavoro:
          torna qui ogni tanto per capire cosa manca.
        </p>
      </header>

      <div className="panel-grid">
        <div className="panel">
          <h3>
            <Icon name="shield" /> Osservazione
          </h3>
          <ul className="kv">
            <li>
              <span>Collector</span>
              <b className={health ? "ok-text" : "bad-text"}>{health ? "attivo" : "offline"}</b>
            </li>
            <li>
              <span>Eventi oggi</span>
              <b>{health?.eventsToday ?? 0}</b>
            </li>
            <li>
              <span>Endpoint in catalogo</span>
              <b>{health?.catalogTotal ?? registry.endpoints.length}</b>
            </li>
            <li>
              <span>Conservazione</span>
              <b>{health?.retentionDays ?? 60} giorni</b>
            </li>
            <li>
              <span>Cartella dati</span>
              <code className="tiny">data/sessions/</code>
            </li>
          </ul>
          {error && <p className="form-error">{error}</p>}
        </div>

        <div className="panel">
          <h3>
            <Icon name="bolt" /> Come attivare
          </h3>
          <ol className="steps">
            <li>Avvia il progetto con <code>npm run dev</code></li>
            <li>Chrome → <code>chrome://extensions</code> → Modalità sviluppatore</li>
            <li>Carica estensione non pacchettizzata → cartella <code>extension/</code></li>
            <li>Apri MagicStore e lavora normalmente</li>
          </ol>
          <p className="muted small">
            In Console: <code>msObserver.mark("lettera di vettura")</code> per etichettare il flusso.
          </p>
        </div>

        <div className="panel">
          <h3>
            <Icon name="shield" /> Sessione
          </h3>
          <ul className="kv">
            <li>
              <span>Stato</span>
              <b className={proxy?.tokenConfigured ? "ok-text" : "bad-text"}>
                {proxy?.tokenConfigured ? "agganciata" : "assente"}
              </b>
            </li>
            <li>
              <span>Origine</span>
              <b>
                {proxy?.tokenSource === "extension"
                  ? "estensione (automatica)"
                  : proxy?.tokenSource === "env"
                    ? "app/.env"
                    : "—"}
              </b>
            </li>
            <li>
              <span>Scadenza</span>
              <b>{expiryText(proxy?.expiresAt ?? null)}</b>
            </li>
          </ul>
          {proxy?.tokenConfigured && proxy.tokenSource === "extension" && (
            <button className="btn btn-ghost" onClick={disconnect} style={{ marginTop: 14 }}>
              Scollega sessione
            </button>
          )}
          <p className="muted small" style={{ marginTop: 12, lineHeight: 1.5 }}>
            Il token resta solo nella memoria del proxy: non viene scritto su disco né nei log, e
            sparisce alla chiusura. Si rinnova da solo alla prima chiamata successiva in MagicStore.
          </p>
        </div>
      </div>

      <div className="coverage-hero">
        <div
          className="donut"
          style={{
            background: `conic-gradient(var(--mint-ink) ${(view?.coverage.percent ?? 0) * 3.6}deg, #ecebe6 0deg)`,
          }}
        >
          <div className="donut-hole">
            <strong>{view?.coverage.percent ?? 0}%</strong>
            <span>mappato</span>
          </div>
        </div>
        <div className="coverage-copy">
          <h3>Copertura della mappatura</h3>
          <p className="muted small">
            Percentuale di endpoint del catalogo che abbiamo già visto in uso almeno una volta.
          </p>
          <div className="mini-stats">
            <div>
              <strong>{view?.coverage.mappedTotal ?? 0}</strong>
              <span>su {view?.coverage.catalogTotal ?? registry.endpoints.length} mappati</span>
            </div>
            <div>
              <strong>{view?.coverage.observedTotal ?? 0}</strong>
              <span>endpoint osservati</span>
            </div>
            <div>
              <strong>{view?.coverage.newEndpoints ?? 0}</strong>
              <span>non in catalogo</span>
            </div>
            <div>
              <strong>{formatDuration(view?.totalMs ?? 0)}</strong>
              <span>tempo osservato</span>
            </div>
          </div>
        </div>
      </div>

      <div className="section-head">
        <h3 className="section-title">Categorie</h3>
        <div className="section-actions">
          <button className="btn btn-ghost" onClick={() => setDemo((value) => !value)}>
            {demo ? "Mostra dati reali" : "Anteprima con dati di esempio"}
          </button>
          <button className="btn btn-soft" onClick={load} disabled={refreshing}>
            <Icon name="arrow" size={14} /> {refreshing ? "Aggiorno…" : "Aggiorna"}
          </button>
        </div>
      </div>

      {demo && <div className="notice notice-warn">Stai guardando dati di esempio, non reali.</div>}

      {!view && !error && <p className="muted">Caricamento osservazioni…</p>}

      {view && (
        <div className="coverage-list">
          {view.coverage.categories.length === 0 && (
            <div className="empty">
              <Icon name="chart" size={28} />
              <p>Nessun evento. Installa l'estensione e lavora qualche minuto su MagicStore.</p>
            </div>
          )}
          {view.coverage.categories.map((row) => (
            <div className="coverage-row" key={row.name}>
              <div className="coverage-name">
                <strong>{row.name}</strong>
                <span className="muted small">
                  {row.mapped}/{row.cataloged} mappati
                  {row.unmapped > 0 && <em className="new-tag"> +{row.unmapped} nuovi</em>}
                </span>
              </div>
              <div className="bar">
                <div className={`bar-fill ${tone(row.percent)}`} style={{ width: `${row.percent}%` }} />
              </div>
              <span className={`coverage-percent ${tone(row.percent)}-text`}>{row.percent}%</span>
            </div>
          ))}
        </div>
      )}

      {unmapped.length > 0 && (
        <>
          <h3 className="section-title">Nuovi comandi osservati (da classificare)</h3>
          <div className="rank-list">
            {unmapped.map((endpoint) => (
              <div className="rank-row" key={`${endpoint.method} ${endpoint.path}`}>
                <MethodBadge method={endpoint.method} />
                <div className="rank-main">
                  <code className="rank-path">{endpoint.path}</code>
                  <span className="muted small">
                    ipotesi: {endpoint.category} · {endpoint.confidence} · {endpoint.calls} chiamate
                  </span>
                </div>
                <span className="chip">{formatDuration(endpoint.totalMs)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {view && view.flows.length > 0 && (
        <>
          <h3 className="section-title">Flussi osservati</h3>
          <div className="rank-list">
            {view.flows.map((flow) => (
              <div className="rank-row" key={flow.name}>
                <span className="flow-dot" />
                <div className="rank-main">
                  <strong>{flow.name}</strong>
                  <span className="muted small">
                    {flow.endpoints} endpoint · {flow.calls} chiamate
                  </span>
                </div>
                <span className="chip">{formatDuration(flow.totalMs)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="muted tiny footnote">
        L'osservazione non raccoglie header di autenticazione né valori delle risposte: solo
        metadati e nomi dei campi. Dimensione dati osservati:{" "}
        {formatBytes(view?.totalBytes ?? 0)}.
      </p>
    </section>
  );
}
