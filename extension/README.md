# MagicStore Observer (estensione Chrome)

Osservazione **sempre attiva** delle operazioni MagicStore. Non richiede di incollare
script in Console e non si ferma quando la pagina viene ricaricata.

## Cosa fa

- intercetta fetch/XHR verso `/D/api/` su `app.magicstore.cloud`
- invia al collector locale (`http://127.0.0.1:8787/__collector/events`) solo:
  metodo, path normalizzato, query, status, durata, byte, chiavi della richiesta,
  **forma** delle risposte (nomi campi + tipi) e link a PDF individuati
- se il collector è spento, accoda gli eventi e li reinvia appena torna disponibile

## Cosa non fa

- non legge header `Authorization` / `Cookie`
- non salva valori delle risposte
- non modifica nulla su MagicStore (sola osservazione)

## Installazione (una volta)

1. Avvia il collector: dalla radice del progetto `npm run dev`
2. Apri Chrome → `chrome://extensions`
3. Attiva **Modalità sviluppatore** (in alto a destra)
4. **Carica estensione non pacchettizzata** → seleziona la cartella `extension/`
5. Apri `https://app.magicstore.cloud/D/app/` e lavora normalmente

Il badge sull'icona mostra quanti eventi sono in coda. Quando il collector risponde,
il badge si svuota.

## Segmentare i flussi

Aprendo la Console di MagicStore puoi marcare il flusso corrente:

```js
msObserver.mark("ricerca prodotti")
msObserver.mark("lettera di vettura")
msObserver.mark("upload foto")
```

Tutti gli eventi successivi vengono attribuiti a quel flusso, e la classifica in
Impostazioni li raggruppa. `msObserver.status()` mostra lo stato.

## Nota

L'estensione vive solo sul tuo browser e parla solo con `127.0.0.1`.
Per rimuoverla: `chrome://extensions` → Rimuovi. Non serve disinstallare altro.
