import { useMemo, useState } from "react";
import type { TableData } from "../api/resource";
import { cellTitle, columnLabel, formatCell } from "../api/resource";
import { Icon } from "./Icon";

interface Props {
  data: TableData;
  onRefresh: () => void;
  refreshing: boolean;
  emptyText?: string;
}

const PAGE = 100;

export function DataTable({ data, onRefresh, refreshing, emptyText }: Props) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return data.rows;
    return data.rows.filter((row) => {
      if (data.columns.some((column) => cellTitle(row[column], column).toLowerCase().includes(needle))) {
        return true;
      }
      try {
        return JSON.stringify(row).toLowerCase().includes(needle);
      } catch {
        return false;
      }
    });
  }, [data, query]);

  const visible = filtered.slice(0, limit);

  return (
    <div className="data-card">
      <div className="data-toolbar">
        <div className="search-pill compact">
          <Icon name="search" size={16} />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(PAGE);
            }}
            placeholder="Cerca in questa tabella…"
            aria-label="Cerca nella tabella"
          />
        </div>
        <span className="chip">
          {filtered.length.toLocaleString("it-IT")} {filtered.length === 1 ? "riga" : "righe"}
          {data.total !== null && data.total !== filtered.length && !query
            ? ` di ${data.total.toLocaleString("it-IT")}`
            : ""}
        </span>
        <button className="btn btn-soft" onClick={onRefresh} disabled={refreshing}>
          <Icon name="arrow" size={14} /> {refreshing ? "Aggiorno…" : "Aggiorna"}
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="table-empty">
          <Icon name="search" size={24} />
          <p>{query ? "Nessuna riga corrisponde alla ricerca." : emptyText ?? "Nessun dato da mostrare."}</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {data.columns.map((column) => (
                    <th key={column}>{columnLabel(column)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((row, index) => (
                  <tr key={index}>
                    {data.columns.map((column) => (
                      <td key={column} title={cellTitle(row[column], column)}>
                        {formatCell(row[column], column)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filtered.length > visible.length && (
            <div className="table-more">
              <span className="muted small">
                Mostrate {visible.length} di {filtered.length.toLocaleString("it-IT")}
              </span>
              <button className="btn btn-soft" onClick={() => setLimit((value) => value + PAGE)}>
                Mostra altre {Math.min(PAGE, filtered.length - visible.length)}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
