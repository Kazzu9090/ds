import { useEffect, useState } from "react";
import { loadRegistry } from "./api/registry";
import type { ProxyHealth, Registry } from "./api/types";
import { Icon } from "./components/Icon";
import { Dashboard } from "./pages/Dashboard";
import { Explorer } from "./pages/Explorer";
import { Orders } from "./pages/Orders";
import { Products } from "./pages/Products";
import { Settings } from "./pages/Settings";
import { Warehouse } from "./pages/Warehouse";

const NAV = [
  { id: "dashboard", label: "Dashboard" },
  { id: "magazzino", label: "Magazzino" },
  { id: "prodotti", label: "Prodotti" },
  { id: "ordini", label: "Ordini" },
  { id: "esplora", label: "Esplora API" },
];

function useRoute(): string {
  const read = () => window.location.hash.replace(/^#\//, "") || "dashboard";
  const [route, setRoute] = useState(read);

  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return route;
}

export function App() {
  const route = useRoute();
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<ProxyHealth | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  useEffect(() => {
    loadRegistry()
      .then(setRegistry)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  useEffect(() => {
    let alive = true;

    const loadHealth = () => {
      fetch("/__proxy/health")
        .then((response) =>
          response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))
        )
        .then((data: ProxyHealth) => {
          if (!alive) return;
          setHealth(data);
          setHealthError(null);
        })
        .catch((err: unknown) => {
          if (!alive) return;
          setHealth(null);
          setHealthError(err instanceof Error ? err.message : String(err));
        });
    };

    loadHealth();
    const timer = setInterval(loadHealth, 20_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const sessionLabel = !health
    ? "proxy offline"
    : !health.tokenConfigured
      ? "in attesa di sessione"
      : health.tokenSource === "extension"
        ? "sessione agganciata"
        : "sessione .env";

  const connected = Boolean(health?.tokenConfigured);
  const proxyOnline = health !== null || healthError === null;

  const sessionTitle = !health
    ? healthError ?? "Verifica del proxy"
    : health.expiresAt
      ? `Sessione valida fino alle ${new Date(health.expiresAt).toLocaleTimeString("it-IT")}`
      : health.tokenConfigured
        ? "Sessione attiva (scadenza non dichiarata)"
        : "Apri MagicStore con l'estensione attiva per agganciare la sessione";

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/dashboard">
          <span className="logo">MS</span>
          <span>Accelerator</span>
        </a>

        <nav className="nav-pill">
          {NAV.map((item) => (
            <a
              key={item.id}
              href={`#/${item.id}`}
              className={route === item.id ? "nav-link active" : "nav-link"}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="topbar-right">
          <span
            className={
              health?.tokenConfigured ? "health health-ok" : health ? "health health-warn" : "health"
            }
            title={sessionTitle}
          >
            <span className="dot" />
            {sessionLabel}
          </span>
          <a
            href="#/impostazioni"
            className={route === "impostazioni" ? "gear active" : "gear"}
            title="Impostazioni e avanzamento mappatura"
            aria-label="Impostazioni"
          >
            <Icon name="settings" size={19} />
          </a>
        </div>
      </header>

      <main>
        {error && <div className="notice notice-error">{error}</div>}
        {!registry && !error && <p className="muted">Caricamento catalogo…</p>}

        {registry && route === "dashboard" && (
          <Dashboard registry={registry} connected={connected} />
        )}

        {registry && route === "magazzino" && (
          <Warehouse connected={connected} proxyOnline={proxyOnline} />
        )}

        {registry && route === "prodotti" && (
          <Products connected={connected} proxyOnline={proxyOnline} />
        )}

        {registry && route === "ordini" && (
          <Orders connected={connected} proxyOnline={proxyOnline} />
        )}

        {registry && route === "esplora" && <Explorer registry={registry} />}
        {registry && route === "impostazioni" && <Settings registry={registry} />}
      </main>

      <footer className="footer">
        Prototipo di analisi interna · nessuna credenziale salvata · non è documentazione ufficiale
        MagicStore
      </footer>
    </div>
  );
}
