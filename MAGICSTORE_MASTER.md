# MAGICSTORE ACCELERATOR — DOCUMENTO MASTER

- **Versione:** 1.3
- **Ultimo aggiornamento:** 2026-11-27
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

**Endpoint catalogati:** 73

| Stato | Endpoint |
| --- | ---: |
| VERIFICATO | 0 |
| INDIVIDUATO | 73 |
| DOCUMENTATO | 0 |
| NON DISPONIBILE | 0 |
| DA VERIFICARE | 0 |

| Area | Endpoint | Lettura | Scrittura |
| --- | ---: | ---: | ---: |
| Ricerca | 5 | 4 | 1 |
| Prodotti | 3 | 3 | 0 |
| Magazzino | 2 | 2 | 0 |
| Vendite | 6 | 6 | 0 |
| Ordini | 3 | 3 | 0 |
| Fatturazione | 1 | 1 | 0 |
| Spedizioni | 7 | 6 | 1 |
| Organizzazione | 9 | 8 | 1 |
| Canali web | 8 | 8 | 0 |
| Prezzi | 2 | 2 | 0 |
| Integrazioni | 11 | 11 | 0 |
| Licenze | 6 | 6 | 0 |
| Configurazione | 16 | 16 | 0 |
| **Totale** | **73** | **70** | **3** |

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

| ID | Metodo | Endpoint | Area | Stato | Note |
| --- | --- | --- | --- | --- | --- |
| `search.generic` | POST | `/D/api/v2/search` | Ricerca | INDIVIDUATO | Motore di ricerca generale. Query locale=it, Content-Type application/json;charset=UTF-8. Risposta 200 con header x-msj-count-exact. Payload e filtri da acquisire. Una rilevazione indica il metodo come GET: verificare. |
| `search.pickingList` | GET | `/D/api/v2/search/PICKING_LIST` | Ricerca | INDIVIDUATO | Ricerche relative alle liste di prelievo. |
| `search.productVariants` | GET | `/D/api/v2/search/WEB_PRODUCT_VARIANT` | Ricerca | INDIVIDUATO | Ricerca varianti prodotto. Risposta osservata ~873-894 KB: verificare campi, paginazione e dimensione effettiva. |
| `search.returns` | GET | `/D/api/v2/search/WEB_RETURN` | Ricerca | INDIVIDUATO | Ricerca resi. |
| `search.sales` | GET | `/D/api/v2/search/WEB_SALE` | Ricerca | INDIVIDUATO | Ricerca vendite. Trasferimento osservato fino a ~1746 KB: candidato principale per paginazione. |
| `products.filterVariants` | GET | `/D/api/v2/product/filter/variants` | Prodotti | INDIVIDUATO | Filtri disponibili sulle varianti. |
| `products.creationMethods` | GET | `/D/api/v2/product/product/creationMethods` | Prodotti | INDIVIDUATO | Modalità di creazione prodotto disponibili. |
| `products.identifierLevels` | GET | `/D/api/v2/product/productIdentifier/levels` | Prodotti | INDIVIDUATO | Livelli degli identificativi prodotto. |
| `warehouse.logical` | GET | `/D/api/warehouse/logical` | Magazzino | INDIVIDUATO | Magazzini logici configurati: id, descrizione, relazione con punti vendita, permessi. |
| `warehouse.quantity` | GET | `/D/api/warehouse/quantity` | Magazzino | INDIVIDUATO | Giacenze/disponibilità. Da chiarire: per prodotto, variante, magazzino, impegnate, disponibili, filtri. |
| `sales.list` | GET | `/D/api/web/sale/` | Vendite | INDIVIDUATO | Elenco vendite. |
| `sales.detail` | GET | `/D/api/web/sale/{id}` | Vendite | INDIVIDUATO | Dettaglio vendita. {id} = identificativo variabile. |
| `sales.tracking` | GET | `/D/api/web/sale/{id}/tracking` | Vendite | INDIVIDUATO | Tracking spedizione. Percorso osservato per Poste. |
| `sales.carriers` | GET | `/D/api/web/sale/carriers` | Vendite | INDIVIDUATO | Corrieri disponibili per le spedizioni. |
| `sales.poste` | GET | `/D/api/web/sale/poste/` | Vendite | INDIVIDUATO | Integrazione Poste per la vendita. Contratto da verificare. |
| `sales.transferVariantEntries` | GET | `/D/api/web/sale/transfervariantentrybysaleids` | Vendite | INDIVIDUATO | Righe variante collegate a un insieme di vendite. |
| `sales.printDeliveryDocumentation` | POST | `/D/api/web/sale/printDeliveryDocumentation` | Spedizioni | INDIVIDUATO | Stampa della documentazione di consegna, genera il popup posteWaybillPopup.html. POST con body JSON (49 byte osservati), query ?locale=it, content-type application/json;charset=UTF-8 (AngularJS $http su XHR), risposta 200 con content-length 0 (nessun contenuto restituito). Osservata nell'HAR del 2026-12-03. Payload esatto da acquisire con l'HAR completo. |
| `orders.list` | GET | `/D/api/web/storePreparation/order/` | Ordini | INDIVIDUATO | Elenco ordini in preparazione. Parametri da verificare. |
| `orders.detail` | GET | `/D/api/web/storePreparation/order/{id}` | Ordini | INDIVIDUATO | Dettaglio ordine in preparazione. |
| `orders.status` | GET | `/D/api/web/storePreparation/status` | Ordini | INDIVIDUATO | Stati di preparazione ordini. |
| `invoicing.electronicInvoices` | GET | `/D/api/electronicInvoicing/electronicInvoices` | Fatturazione | INDIVIDUATO | Fatture elettroniche. |
| `auth.permissionsAll` | GET | `/D/api/auth/permission/all` | Organizzazione | INDIVIDUATO | Elenco completo permessi. Utile per il controllo accessi del nuovo tool. |
| `auth.permissionCompanyUnitTypes` | GET | `/D/api/auth/permission/companyUnitTypesPermissionsList` | Organizzazione | INDIVIDUATO | Permessi per tipologia di unità aziendale. |
| `auth.permissionViewControlLevel` | GET | `/D/api/auth/permission/viewcontrollevel` | Organizzazione | INDIVIDUATO | Livelli di controllo di una vista. |
| `auth.permissionViewIdPermissionName` | GET | `/D/api/auth/permission/viewidpermissionname` | Organizzazione | INDIVIDUATO | Mappatura vista/id permesso. |
| `auth.user` | GET | `/D/api/auth/user/{id}` | Organizzazione | INDIVIDUATO | Dati utente. |
| `auth.changeTenantHierarchy` | POST | `/D/api/auth/user/changeTenantHierarchy` | Organizzazione | INDIVIDUATO | Cambio unità aziendale della sessione. Scrittura: payload da acquisire. Bloccato dal proxy in modalità read-only. |
| `company.tenantHierarchy` | GET | `/D/api/company/tenanthierarchy` | Organizzazione | INDIVIDUATO | Gerarchia aziendale e unità. |
| `company.tenantHierarchyDetail` | GET | `/D/api/company/tenanthierarchy/{id}` | Organizzazione | INDIVIDUATO | Dettaglio nodo della gerarchia. |
| `company.businessUnits` | GET | `/D/api/company/tenanthierarchy/{id}/businessUnit` | Organizzazione | INDIVIDUATO | Unità aziendali del nodo. |
| `publish.list` | GET | `/D/api/v2/web/publish` | Canali web | INDIVIDUATO | Pubblicazione prodotti sui canali web. |
| `publish.info` | GET | `/D/api/v2/web/publish/info` | Canali web | INDIVIDUATO | Informazioni di pubblicazione. Risposta osservata ~246 KB. |
| `publish.summary` | GET | `/D/api/v2/web/publish/summary` | Canali web | INDIVIDUATO | Riepilogo pubblicazioni. |
| `channel.list` | GET | `/D/api/web/channel` | Canali web | INDIVIDUATO | Elenco canali web. |
| `channel.detail` | GET | `/D/api/web/channel/{id}` | Canali web | INDIVIDUATO | Dettaglio canale. |
| `channel.byType` | GET | `/D/api/web/channel/byType` | Canali web | INDIVIDUATO | Canali filtrati per tipo. |
| `channel.search` | GET | `/D/api/web/channel/search` | Canali web | INDIVIDUATO | Ricerca canali. |
| `channel.types` | GET | `/D/api/web/channel/types` | Canali web | INDIVIDUATO | Tipologie di canale. |
| `price.assignedLists` | GET | `/D/api/price/priceList/assigned` | Prezzi | INDIVIDUATO | Listini assegnati. |
| `price.promos` | GET | `/D/api/price/promo` | Prezzi | INDIVIDUATO | Promozioni. |
| `support.basecampProject` | GET | `/D/api/basecamp/get_project_id` | Integrazioni | INDIVIDUATO | Identificativo progetto Basecamp. |
| `integrations.active` | GET | `/D/api/comm/integration/allActive/` | Integrazioni | INDIVIDUATO | Integrazioni attive. |
| `config.wizard` | GET | `/D/api/conf/wizard` | Integrazioni | INDIVIDUATO | Configurazione wizard. |
| `contract.me` | GET | `/D/api/contract/me` | Integrazioni | INDIVIDUATO | Contratto corrente. |
| `contract.pending` | GET | `/D/api/contract/pending` | Integrazioni | INDIVIDUATO | Contratti in attesa. |
| `dashboard.home` | GET | `/D/api/dashboard/home` | Integrazioni | INDIVIDUATO | Dati della dashboard nativa: riferimento per la dashboard del nuovo tool. |
| `employee.detail` | GET | `/D/api/employee/{id}` | Integrazioni | INDIVIDUATO | Dati dipendente/operatore. |
| `config.frontend` | GET | `/D/api/frontend/config` | Integrazioni | INDIVIDUATO | Configurazione frontend. Candidato per cache locale. |
| `notifications.list` | GET | `/D/api/user/notification` | Integrazioni | INDIVIDUATO | Notifiche utente. |
| `support.zendesk` | GET | `/D/api/zendesk/{id}` | Integrazioni | INDIVIDUATO | Risorsa Zendesk. |
| `support.zendeskSearch` | GET | `/D/api/zendesk/searchArticles` | Integrazioni | INDIVIDUATO | Ricerca articoli di assistenza. |
| `license.chatAvailable` | GET | `/D/api/license/chatAvailable` | Licenze | INDIVIDUATO | Disponibilità chat in licenza. |
| `license.current` | GET | `/D/api/license/currentLicense` | Licenze | INDIVIDUATO | Licenza corrente. |
| `license.hiddenMenuItems` | GET | `/D/api/license/licenseMenuItemsToHide` | Licenze | INDIVIDUATO | Voci di menu da nascondere in base alla licenza. |
| `license.summary` | GET | `/D/api/license/licenseSummary` | Licenze | INDIVIDUATO | Riepilogo licenza. |
| `license.maxLimitPercentage` | GET | `/D/api/license/maxLimitPercentage` | Licenze | INDIVIDUATO | Percentuale di utilizzo dei limiti. |
| `license.operationalLimitsTransition` | GET | `/D/api/license/operationalLimitsTransition` | Licenze | INDIVIDUATO | Transizione dei limiti operativi. |
| `enum.barcodeType` | GET | `/D/api/enum/barcodeType` | Configurazione | INDIVIDUATO | Tipi di barcode. |
| `enum.characterEncoding` | GET | `/D/api/enum/characterEncoding` | Configurazione | INDIVIDUATO | Codifiche caratteri. |
| `enum.country` | GET | `/D/api/enum/country` | Configurazione | INDIVIDUATO | Paesi. |
| `enum.currencies` | GET | `/D/api/enum/currencies` | Configurazione | INDIVIDUATO | Enumerazione valute. |
| `enum.dataTransferArea` | GET | `/D/api/enum/dataTransferArea` | Configurazione | INDIVIDUATO | Aree di trasferimento dati. |
| `enum.locales` | GET | `/D/api/enum/locales` | Configurazione | INDIVIDUATO | Localizzazioni. |
| `enum.measurementUnit` | GET | `/D/api/enum/measurementUnit` | Configurazione | INDIVIDUATO | Unità di misura. |
| `enum.operationType` | GET | `/D/api/enum/operationType` | Configurazione | INDIVIDUATO | Tipi di operazione (possibile chiave per le movimentazioni). |
| `enum.separatorCharacter` | GET | `/D/api/enum/separatorCharacter` | Configurazione | INDIVIDUATO | Caratteri separatori. |
| `enum.textMarker` | GET | `/D/api/enum/textMarker` | Configurazione | INDIVIDUATO | Marcatori di testo per import/export. |
| `enum.timezones` | GET | `/D/api/enum/timezones` | Configurazione | INDIVIDUATO | Fusi orari. |
| `enum.weekdays` | GET | `/D/api/enum/weekdays` | Configurazione | INDIVIDUATO | Enumerazione giorni. |
| `labels.formats` | GET | `/D/api/labels/formats` | Configurazione | INDIVIDUATO | Formati etichette. Utile per il modulo spedizioni. |
| `labels.templates` | GET | `/D/api/labels/templates` | Configurazione | INDIVIDUATO | Template etichette. |
| `msj.lastUpdateDate` | GET | `/D/api/msj/versions/lastUpdateDate` | Configurazione | INDIVIDUATO | Data ultimo aggiornamento. |
| `msj.latestVersion` | GET | `/D/api/msj/versions/latest` | Configurazione | INDIVIDUATO | Versione più recente del backend. |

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
