# DSMagic — MagicStore Accelerator

Analisi API e prototipo di interfaccia operativa alternativa a MagicStore.
Nasce dai documenti originali conservati in `docs/Docs_originali(base da cui siamo partiti)/`
(`Progetto.txt`, `API TEST.txt`, `API TEST2.txt`, `Script di analisi.txt`), fusi in un unico
punto di riferimento aggiornabile.

## Struttura

```
data/endpoints.json          <- FONTE UNICA: catalogo endpoint (modifica qui)
docs/master.template.md      <- testo del documento master, con segnaposto
scripts/build-docs.mjs       <- genera MAGICSTORE_MASTER.md + app/public/endpoints.json
scripts/magicstore-capture-v2.js  <- script DevTools da incollare nella Console

MAGICSTORE_MASTER.md         <- GENERATO da data/endpoints.json (non editare a mano)

app/                         <- prototipo web
  server/proxy.mjs           <- proxy locale: inietta il Bearer lato server
  server/collector.mjs       <- riceve gli eventi, calcola copertura e classifica
  scripts/dev.mjs            <- avvia proxy + Vite insieme
  src/                       <- React + TypeScript

extension/                   <- estensione Chrome "MagicStore Observer"
  manifest.json
  content/capture.js         <- intercetta le chiamate /D/api/
  content/bridge.js          <- ponte pagina -> estensione
  background.js              <- coda e invio al collector

data/sessions/               <- eventi osservati (JSONL, ignorati da git)
```

## 2. Setup

```bash
# 1. dipendenze del frontend
npm run setup

# 2. rigenera documentazione e dati dell'app
npm run docs

# 3. avvia tutto (proxy su 8787 + UI su 5173, il browser si apre da solo)
npm run dev
```

Il token **non va più incollato**: l'estensione lo aggancia da sola dalla prima chiamata
MagicStore. `app/.env` serve solo come fallback manuale (`Copy-Item app\.env.example app\.env`).

### Sessione automatica

1. Lavora su MagicStore con l'estensione attiva
2. La prima chiamata `/D/api/` porta con sé il Bearer
3. L'estensione lo invia a `POST /__session/token`
4. Il proxy lo tiene **solo in memoria** e lo usa per tutte le chiamate del tool
5. Scade da solo (legge `exp` dal JWT); si rinnova alla chiamata successiva

Il token non viene mai scritto su disco, non entra nei log e non finisce in
`data/sessions/`. In Impostazioni c'è “Scollega sessione” per azzerarlo subito.

## Sicurezza

- Il proxy ascolta solo su `127.0.0.1` e inoltra solo path `/D/api/`.
- Modalità **read-only** di default: `PUT`/`PATCH`/`DELETE` vengono bloccati con 403.
  Per abilitarli serve `MAGICSTORE_ALLOW_WRITE=1` in `app/.env`. I `POST` di sola lettura
  già noti (il motore di ricerca `/D/api/v2/search`) restano consentiti.
- Nessun header di autenticazione viene loggato o restituito al browser.
- Se una sessione è stata condivisa per errore: invalidala e rifai l'accesso.

## L'app

**Tab principali (lavoro quotidiano)**

- **Dashboard** — stato della sessione e azioni rapide.
- **Magazzino / Prodotti / Ordini** — tabelle con i **dati reali del tuo account**.
  Senza sessione collegata restano vuote: nessun dato finto o di esempio. C'è un campo di
  ricerca interno che non perde il contesto quando cambi schermata.
- **Esplora API** — l'unico posto in cui vedi il catalogo degli endpoint, con il runner per
  provarli. È uno strumento tecnico, non una schermata operativa.

**Impostazioni** — icona ingranaggio in alto a destra, volutamente defilata:
stato dell'osservazione, percentuale di copertura, categorie mappate, nuovi endpoint
osservati e flussi. Si aggiorna ogni 15 secondi.

## Osservazione sempre attiva

1. `npm run dev` (avvia UI + proxy + collector)
2. Chrome → `chrome://extensions` → Modalità sviluppatore → **Carica estensione non
   pacchettizzata** → cartella `extension/`
3. Lavora normalmente su MagicStore: ogni chiamata `/D/api/` finisce in `data/sessions/`
4. In Console puoi etichettare il flusso:

```js
msObserver.mark("lettera di vettura")
msObserver.mark("ricerca prodotti")
msObserver.status()
```

Il badge sull'icona dell'estensione mostra gli eventi in coda quando il collector è spento:
si svuota appena torna disponibile.

## Aggiornare la mappatura

1. Aggiungi o modifica un endpoint in `data/endpoints.json`
2. Esegui `npm run docs`

Il documento master e il catalogo dell'app si aggiornano insieme.

### Campi di un endpoint

| Campo | Valore |
| --- | --- |
| `id` | identificativo univoco (`gruppo.nome`) |
| `method` | `GET`, `POST`, … |
| `path` | path completo con `{id}` per i segmenti variabili |
| `group` | area funzionale (guida la navigazione dell'app) |
| `status` | `VERIFICATO` / `INDIVIDUATO` / `DOCUMENTATO` / `NON DISPONIBILE` / `DA VERIFICARE` |
| `notes` | cosa manca o cosa è stato osservato |
| `source` | file da cui proviene la rilevazione |

## Cattura del traffico (fase di analisi)

1. Apri MagicStore, F12 → Console
2. Incolla `scripts/magicstore-capture-v2.js`
3. Naviga in **una** sezione alla volta
4. `magicCapture2.stop()` → scarica JSON, CSV e Markdown

Comandi utili:

```js
magicCapture2.table()               // tabella aggregata
magicCapture2.exportJSON()          // report completo con payload/risposte
magicCapture2.exportCSV()           // una riga per endpoint
magicCapture2.exportMarkdown()      // tabella pronta per la documentazione
magicCapture2.diff(altroReport)     // confronto tra due sessioni
magicCapture2.setConfig({ dedupeWindowMs: 0 })  // registra anche le GET duplicate
```

Il report JSON è la sorgente per compilare i contratti in `data/endpoints.json`.

## Stato attuale

- 72 endpoint catalogati, **0 verificati** (70 in lettura, 2 con metodo di scrittura)
- Aree coperte: ricerca, prodotti, magazzino (solo lettura), vendite, ordini, fatturazione,
  organizzazione, canali web, prezzi, integrazioni, licenze, configurazione
- **Buchi principali:** movimentazioni di magazzino (carico/scarico/rettifica/trasferimento),
  fotografie articoli, spedizioni/etichette, tutte le API di scrittura

## Nota

`/D/api/` è l'API interna dell'app MagicStore, non un'API pubblica documentata. Questo progetto
è un prototipo di analisi interna.