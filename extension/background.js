/**
 * Service worker: accoda gli eventi e li invia al collector locale.
 * Se il collector è spento, gli eventi restano in coda e vengono ritentati.
 */

const ENDPOINT = "http://127.0.0.1:8787/__collector/events";
const SESSION_ENDPOINT = "http://127.0.0.1:8787/__session/token";
const QUEUE_KEY = "ms-queue";
const FLUSH_EVERY = 20; // eventi
const MAX_QUEUE = 2000;

let flushing = false;
let tokenAttivo = false;

async function aggiornaBadgeStato() {
  if (tokenAttivo) {
    await chrome.action.setBadgeText({ text: "TOK" });
    await chrome.action.setBadgeBackgroundColor({ color: "#0b6b47" }); // verde = agganciato
  } else {
    await chrome.action.setBadgeText({ text: "" });
    await chrome.action.setBadgeBackgroundColor({ color: "#b4441c" }); // arancio = nessun token
  }
}

async function avvisaPagina(message) {
  try {
    const tabs = await chrome.tabs.query({ url: "https://app.magicstore.cloud/*" });
    for (const tab of tabs) {
      if (typeof tab.id !== "number") continue;
      try { await chrome.tabs.sendMessage(tab.id, message); } catch {}
    }
  } catch {}
}

async function getQueue() {
  const stored = await chrome.storage.local.get(QUEUE_KEY);
  return Array.isArray(stored[QUEUE_KEY]) ? stored[QUEUE_KEY] : [];
}

async function setQueue(queue) {
  await chrome.storage.local.set({ [QUEUE_KEY]: queue.slice(-MAX_QUEUE) });
}

async function updateBadge() {
  try {
    const queue = await getQueue();
    await chrome.action.setBadgeText({ text: queue.length ? String(queue.length) : "" });
    await chrome.action.setBadgeBackgroundColor({ color: queue.length ? "#b4441c" : "#0b6b47" });
  } catch {
    // azione non disponibile: nessun problema
  }
}

async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    let queue = await getQueue();
    while (queue.length) {
      const batch = queue.slice(0, 100);
      let response;
      try {
        response = await fetch(ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ events: batch }),
        });
      } catch {
        break; // collector spento: riproveremo
      }
      if (!response.ok) break;

      queue = queue.slice(batch.length);
      await setQueue(queue);
    }
  } finally {
    flushing = false;
    await updateBadge();
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "ms-token" && typeof message.token === "string") {
    (async () => {
      try {
        const response = await fetch(SESSION_ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            token: message.token,
            env: message.env,
            tenantId: message.tenantId,
          }),
        });
        if (response.ok) {
          tokenAttivo = true;
          await aggiornaBadgeStato();
          await avvisaPagina({ type: "ms-token-ok", token: message.token });
        } else {
          tokenAttivo = false;
          await aggiornaBadgeStato();
        }
        sendResponse({ ok: response.ok, status: response.status });
      } catch {
        sendResponse({ ok: false, status: 0 });
      }
    })();

    return true;
  }

  if (message?.type !== "ms-event" || !message.event) return;

  (async () => {
    const queue = await getQueue();
    queue.push(message.event);
    await setQueue(queue);

    if (queue.length >= FLUSH_EVERY) await flush();
    else await updateBadge();

    sendResponse({ ok: true, queued: queue.length });
  })();

  return true; // risposta asincrona
});

chrome.alarms.create("ms-flush", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "ms-flush") flush();
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("ms-flush", { periodInMinutes: 0.5 });
  updateBadge();
});

updateBadge();
