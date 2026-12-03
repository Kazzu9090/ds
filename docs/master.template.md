# MAGICSTORE ACCELERATOR — DOCUMENTO MASTER

- **Versione:** {{VERSION}}
- **Ultimo aggiornamento:** {{UPDATED}}
- **Applicazione analizzata:** [https://app.magicstore.cloud/](https://app.magicstore.cloud/)
- **Base API:** `https://app.magicstore.cloud/D/api/`
- **Ambiente:** `D`
- **Stato:** mappatura in corso — nessun endpoint ancora classificato come VERIFICATO

> Documento generato automaticamente da `data/endpoints.json` tramite `npm run docs`.
> Non modificare questo file a mano: aggiorna il JSON e rigenera.

---

## 1. Obiettivo

Realizzare **MagicStore Accelerator**, un'applicazione indipendente che offre un'interfaccia
operativa più rapida, moderna e intuitiva rispetto a quella nativa di MagicStore, mantenendo
MagicStore come sistema di riferimento per i dati.

Problemi che il nuovo tool deve risolvere:

- lentezza delle operazioni quotidiane;
- navigazione complessa tra schermate;
- troppi passaggi manuali;
- gestione simultanea di molti prodotti poco efficiente;
- magazzino e ricerca prodotti da semplificare;
- necessità di automatizzare attività ripetitive.

### Vincolo fondamentale

`/D/api/` è l'**API interna** dell'applicazione web, autenticata con Bearer di sessione e
header proprietari (`msj-env`, `msj-tenant-id`). Non risulta documentazione pubblica del
fornitore. Di conseguenza:

- il tool resta, in questa fase, uno strumento di **analisi e prototipo interno**;
- per un uso in produzione serve **autorizzazione esplicita di MagicStore** (API ufficiali o
  integrazione concordata);
- non si aggirano permessi, limiti di licenza o controlli di accesso;
- nessun token, cookie o credenziale viene salvato nel codice o nella documentazione.

---

## 2. Stato della mappatura

**Endpoint catalogati:** {{TOTAL}}

{{BY_STATUS}}

{{BY_GROUP}}

### Legenda stato

| Stato | Significato |
| --- | --- |
| **VERIFICATO** | Comportamento testato e compreso |
| **INDIVIDUATO** | Rilevato nel traffico, non ancora analizzato |
| **DOCUMENTATO** | Presente nella documentazione ufficiale del fornitore |
| **NON DISPONIBILE** | Non accessibile con le autorizzazioni attuali |
| **DA VERIFICARE** | Informazioni insufficienti |

Nessun endpoint è oggi **VERIFICATO**: mancano payload e risposte documentati. Questa è la
priorità assoluta prima di scrivere codice di produzione.

---

## 3. Catalogo endpoint

{{API_TABLE}}

---

## 4. Cosa manca (blocco attuale)

Per passare da "endpoint individuato" a "endpoint verificato" serve, per ognuno:

1. metodo HTTP effettivo;
2. parametri di query e path;
3. payload di richiesta (per POST/PUT/PATCH);
4. risposta completa con campi e tipi;
5. codice di stato e comportamento in errore;
6. permesso richiesto;
7. tempi e dimensione della risposta.

### Priorità alta — Magazzino (nessuna API di scrittura mappata)

- carico merce;
- scarico merce;
- rettifica giacenze;
- trasferimento tra magazzini;
- inventario fisico;
- storico movimentazioni;
- ricezione merce.

Oggi sono noti solo `warehouse/quantity` e `warehouse/logical` in lettura. Le API di
movimentazione sono il vuoto più grande del progetto: senza di esse il modulo Magazzino non
può esistere.

### Priorità media

- creazione e modifica prodotti;
- gestione ordini completa (preparazione, evasione, picking);
- gestione resi completa;
- spedizioni, lettere di vettura, etichette;
- listini e aggiornamenti prezzo;
- fotografie articoli (caricamento, sostituzione, eliminazione);
- utenti e permessi.

---

## 5. Prestazioni osservate

| Endpoint | Risposta osservata |
| --- | --- |
| Ricerca `WEB_SALE` | fino a ~1746 KB |
| Ricerca `WEB_PRODUCT_VARIANT` | ~873–894 KB |
| Ricerca generica (`/v2/search`) | ~313 KB |
| `publish/info` | ~246 KB |

Interventi previsti nel nuovo tool:

- paginazione esplicita di tutte le ricerche;
- cache locale dei dati di configurazione ed enumerazioni;
- caricamento progressivo (prima la lista, poi il dettaglio);
- eliminazione delle richieste duplicate;
- aggiornamenti incrementali delle giacenze;
- operazioni pesanti fuori dal percorso di interfaccia.

I rallentamenti non sono ancora attribuibili con certezza a un singolo endpoint: servono
misure ripetute, ed è esattamente ciò che fa `scripts/magicstore-capture-v2.js`.

---

## 6. Architettura del nuovo software

**Livello 1 — Interfaccia (web)**
Dashboard operativa, ricerca globale, schede prodotto, magazzino, ordini, vendite, resi,
spedizioni, fotografie, e-commerce, report, impostazioni. Moduli sviluppabili in modo
indipendente.

**Livello 2 — Backend di integrazione (locale)**
Autenticazione autorizzata, gestione sessione, proxy verso le API, controllo permessi, cache,
sincronizzazione, log delle operazioni, gestione errori. Nel prototipo attuale è
`app/server/proxy.mjs`: inietta il Bearer lato server, così il token non arriva mai al browser.

**Livello 3 — MagicStore**
Resta il sistema di riferimento. Non si modificano database o controlli di sicurezza del
fornitore.

---

## 7. Roadmap

**Fase 1 — Mappatura** *(in corso)*
Completare i contratti degli endpoint di lettura; mappare le scritture di magazzino.

**Fase 2 — Prototipo**
Dashboard, ricerca prodotti, giacenze, scheda prodotto, elenco ordini.

**Fase 3 — Integrazione**
Collegamento API autorizzate, sincronizzazione, gestione errori, permessi.

**Fase 4 — Ottimizzazione**
Cache, paginazione, riduzione richieste duplicate, tempi di risposta.

**Fase 5 — Produzione**
Test operativi, coerenza dati, sicurezza, autorizzazione del fornitore, distribuzione.

---

## 8. Metodo di lavoro

Per ogni funzionalità:

1. aprire la schermata MagicStore;
2. avviare `magicCapture2` in Console (F12);
3. eseguire **una sola operazione** alla volta;
4. fermare la cattura e salvare JSON + CSV + Markdown;
5. documentare URL, metodo, status, durata, byte, payload, risposta e dipendenze;
6. oscurare dati personali e credenziali;
7. aggiungere l'endpoint a `data/endpoints.json` e rigenerare la documentazione;
8. verificare che l'operazione sia autorizzata.

Non eseguire operazioni distruttive o modifiche reali durante l'analisi.

### Aggiornare la mappatura

```bash
# 1. aggiungi/modifica un endpoint in data/endpoints.json
# 2. rigenera documento master e dati per l'app
npm run docs
```

---

## 9. Osservazione continua

L'avanzamento della mappatura non si annota a mano: viene misurato.

**Estensione Chrome (`extension/`)** — una volta caricata, intercetta fetch/XHR su ogni pagina di
MagicStore e continua a funzionare dopo i refresh. Invia al collector locale:

- metodo, path normalizzato, query, status, durata, byte;
- chiavi dei payload di richiesta (non i valori);
- **forma** delle risposte JSON: nomi dei campi e tipi, non i contenuti;
- link a PDF/etichette individuati nelle risposte;
- il flusso corrente, impostato con `msObserver.mark("lettera di vettura")`.

**Collector locale (`/__collector/*`)** — archivia gli eventi in `data/sessions/AAAA-MM-GG.jsonl`
e calcola la classifica: chiamate, tempo totale, errori, endpoint nuovi.

**Classificazione intelligente** — se l'endpoint è in `data/endpoints.json` vale il gruppo
ufficiale (confidenza "catalogo"); se è sconosciuto viene dedotto dal nome con regole ordinate
(confidenza "euristica") e finisce in "da classificare".

**Copertura** — percentuale di endpoint del catalogo visti in uso almeno una volta sul totale.
Due indicatori distinti:

- *copertura del catalogo*: quanto del noto abbiamo già incontrato;
- *nuovi endpoint*: comandi usati che non sono ancora nel catalogo (il lavoro che manca).

La classifica e le percentuali vivono in **Impostazioni** (icona ingranaggio), fuori dai tab di
lavoro: si controllano periodicamente, non durante l'operatività.

L'osservazione non legge header di autenticazione e non salva valori delle risposte.

## 10. Sicurezza

- Nessun token, cookie, password o chiave in questo documento o nel codice.
- Il token va in `app/.env` (ignorato da git) e viene letto solo dal proxy locale.
- Il proxy ascolta su `127.0.0.1`, accetta solo path `/D/api/` e blocca
  `PUT`/`PATCH`/`DELETE` in modalità read-only.
- Il capture script non intercetta gli header di autenticazione: non li legge proprio.
- È stata condivisa in passato una sessione: va invalidata e rifatto l'accesso.

---

*Documento di lavoro interno. Non costituisce documentazione ufficiale del fornitore MagicStore.*
