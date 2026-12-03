import { useMemo, useState } from "react";
import type { EndpointStatus, Registry } from "../api/types";
import { EndpointItem } from "../components/EndpointRunner";

const STATUSES: EndpointStatus[] = [
  "VERIFICATO",
  "INDIVIDUATO",
  "DOCUMENTATO",
  "NON DISPONIBILE",
  "DA VERIFICARE",
];

export function Explorer({ registry }: { registry: Registry }) {
  const [text, setText] = useState("");
  const [group, setGroup] = useState("tutte");
  const [status, setStatus] = useState("tutti");
  const [method, setMethod] = useState("tutti");

  const groups = useMemo(
    () => [...new Set(registry.endpoints.map((endpoint) => endpoint.group))],
    [registry]
  );

  const filtered = useMemo(() => {
    const needle = text.trim().toLowerCase();
    return registry.endpoints.filter((endpoint) => {
      if (group !== "tutte" && endpoint.group !== group) return false;
      if (status !== "tutti" && endpoint.status !== status) return false;
      if (method !== "tutti" && endpoint.method !== method) return false;
      if (!needle) return true;
      return (
        endpoint.path.toLowerCase().includes(needle) ||
        endpoint.id.toLowerCase().includes(needle) ||
        (endpoint.notes ?? "").toLowerCase().includes(needle)
      );
    });
  }, [registry, text, group, status, method]);

  return (
    <section>
      <header className="page-head">
        <h2>Esplora API</h2>
        <p className="muted">
          Catalogo completo. Usa questa schermata per testare un endpoint e scoprirne il
          contratto reale prima di implementarlo.
        </p>
      </header>

      <div className="filters">
        <input
          className="input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Cerca per path, id o nota…"
        />
        <select className="input" value={group} onChange={(event) => setGroup(event.target.value)}>
          <option value="tutte">Tutte le aree</option>
          {groups.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="tutti">Tutti gli stati</option>
          {STATUSES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={method}
          onChange={(event) => setMethod(event.target.value)}
        >
          <option value="tutti">Tutti i metodi</option>
          <option value="GET">GET</option>
          <option value="POST">POST</option>
        </select>
      </div>

      <p className="muted small">{filtered.length} risultati</p>

      {filtered.map((endpoint) => (
        <EndpointItem key={endpoint.id} endpoint={endpoint} />
      ))}
    </section>
  );
}
