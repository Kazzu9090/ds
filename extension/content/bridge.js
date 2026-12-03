/**
 * Ponte tra la pagina (world MAIN) e il service worker dell'estensione.
 * Vive nel world ISOLATED: ha accesso a chrome.runtime, non al JS della pagina.
 */

const SESSION_KEY = "ms-observer-session";
const PAGE_KEY = "ms-observer-page";

function getSessionId() {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function getPageId() {
  try {
    let id = sessionStorage.getItem(PAGE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(PAGE_KEY, id);
    }
    return id;
  } catch {
    return "sconosciuta";
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.source !== "ms-observer") return;

  if (data.kind === "token" && data.token) {
    try {
      chrome.runtime.sendMessage({
        type: "ms-token",
        token: data.token,
        env: data.env,
        tenantId: data.tenantId,
      });
    } catch {
      // estensione ricaricata
    }
    return;
  }

  if (data.kind === "event" && data.event) {
    try {
      chrome.runtime.sendMessage({
        type: "ms-event",
        event: {
          ...data.event,
          session: getSessionId(),
          pageId: getPageId(),
          page: location.pathname,
        },
      });
    } catch {
      // estensione ricaricata: il messaggio va perso, nessun problema
    }
  }
});

/* Avvisi dal service worker (es. token agganciato) */
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "ms-token-ok") {
    console.log("%c[MagicStore Observer] Token di sessione agganciato al proxy locale!", "color:#0b6b47;font-weight:bold;");
    mostraToast("Token MagicStore agganciato al proxy");
  }
});

function mostraToast(testo) {
  try {
    const el = document.createElement("div");
    el.textContent = testo;
    el.style.cssText = "position:fixed;top:10px;right:10px;background:#0b6b47;color:#fff;padding:8px 12px;border-radius:4px;font-family:sans-serif;font-size:13px;z-index:2147483647;box-shadow:0 2px 8px rgba(0,0,0,.2);";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  } catch {}
}
