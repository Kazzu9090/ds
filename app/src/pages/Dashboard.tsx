import type { Registry } from "../api/types";
import { Icon } from "../components/Icon";

const MODULES = [
  {
    route: "#/magazzino",
    title: "Magazzino",
    text: "I magazzini logici del tuo account",
    icon: "box",
    tone: "mint",
  },
  {
    route: "#/prodotti",
    title: "Prodotti",
    text: "Ricerca per SKU, barcode, variante",
    icon: "tag",
    tone: "lilac",
  },
  {
    route: "#/ordini",
    title: "Ordini",
    text: "Vendite, preparazione, resi",
    icon: "cart",
    tone: "sky",
  },
  {
    route: "#/esplora",
    title: "Esplora API",
    text: "Prova un endpoint e leggi la risposta",
    icon: "layers",
    tone: "butter",
  },
];

const ROADMAP = [
  { icon: "upload", title: "Carico e scarico merce", note: "Non ancora disponibile in questa versione" },
  { icon: "camera", title: "Fotografie articoli", note: "Upload e associazione da collegare" },
  { icon: "truck", title: "Lettere di vettura", note: "Generazione PDF da collegare" },
];

export function Dashboard({ registry, connected }: { registry: Registry; connected: boolean }) {
  const count = (groups: string[]) =>
    registry.endpoints.filter((endpoint) => groups.includes(endpoint.group)).length;

  const areas = [
    { label: "Magazzino", value: count(["Magazzino"]), note: "solo consultazione" },
    { label: "Prodotti e ricerca", value: count(["Ricerca", "Prodotti"]), note: "solo consultazione" },
    { label: "Ordini e vendite", value: count(["Ordini", "Vendite", "Fatturazione"]), note: "solo consultazione" },
    { label: "Canali web", value: count(["Canali web"]), note: "solo consultazione" },
  ];

  const today = new Intl.DateTimeFormat("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  return (
    <section>
      <header className="hero">
        <div>
          <p className="eyebrow">Banco di lavoro · {today}</p>
          <h1>DSMagic Luxury</h1>
          <p className="muted hero-sub">
            Le operazioni che fai ogni giorno, in un'unica schermata. Niente reload, niente
            ricerca da capo.
          </p>
        </div>
        <div className={connected ? "hero-badge" : "hero-badge hero-badge-warn"}>
          <span className={connected ? "pulse" : "pulse pulse-warn"} />
          <div>
            <strong>{connected ? "Sessione collegata" : "Sessione non collegata"}</strong>
            <span className="muted small">
              {connected ? "dati reali del tuo account" : "le schermate di lavoro restano vuote"}
            </span>
          </div>
        </div>
      </header>

      <div className="quick-grid">
        {MODULES.map((module) => (
          <a className="quick" href={module.route} key={module.title}>
            <span className={`quick-icon ${module.tone}`}>
              <Icon name={module.icon} size={22} />
            </span>
            <span className="quick-title">{module.title}</span>
            <span className="quick-text">{module.text}</span>
            <span className="quick-arrow">
              <Icon name="arrow" size={16} />
            </span>
          </a>
        ))}
      </div>

      <div className="bento">
        <div className="bento-main">
          <div className="section-head">
            <h3 className="section-title">Comandi in catalogo</h3>
          </div>
          <div className="area-list">
            {areas.map((area) => (
              <div className="area-row" key={area.label}>
                <div>
                  <strong>{area.label}</strong>
                  <span className="muted small">{area.note}</span>
                </div>
                <span className="area-value">{area.value}</span>
              </div>
            ))}
          </div>
          <p className="muted small bento-note">
            Questi numeri contano gli endpoint del catalogo, non i dati del tuo account: le
            tabelle reali vivono nelle schermate Magazzino, Prodotti e Ordini.
          </p>
        </div>

        <div className="bento-side">
          <div className="section-head">
            <h3 className="section-title">In arrivo</h3>
          </div>
          <div className="roadmap">
            {ROADMAP.map((item) => (
              <div className="roadmap-row" key={item.title}>
                <span className="roadmap-icon">
                  <Icon name={item.icon} size={18} />
                </span>
                <div>
                  <strong>{item.title}</strong>
                  <span className="muted small">{item.note}</span>
                </div>
                <span className="tag-soon">presto</span>
              </div>
            ))}
          </div>
          <a className="btn btn-ink" href="#/esplora">
            Vedi tutti i comandi <Icon name="arrow" size={16} />
          </a>
        </div>
      </div>
    </section>
  );
}
