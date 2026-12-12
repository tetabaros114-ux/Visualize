# Datele din engine pentru platforma organizatorului (Flo v3)

Scris pe 12 dec, pentru sesiunea care implementează machetele din `design/flo_v3/`.
Aici e tot ce a fost adăugat în engine pentru ecranele noi. **Totul e aditiv:** detecția,
tracking-ul, zonele, pragurile și evenimentele existente (`/state`, `/ws`) sunt neschimbate
(evaluările dinainte și de după dau aceleași cifre).

## Pe scurt

| Ce | Unde | Pentru ce din machete |
|---|---|---|
| Istoric pe minut, pe zone | `GET /history`, `GET /history/{camera_id}` | graficele (15 min / 30 min / 1 oră / Azi), „față de acum 10 min”, coloana „Tendință” |
| Alertele de azi, cu stare | `GET /alerts`, `GET /alerts/{id}` | lista de alerte, „Alerte active 2 · 1 critică · 7 azi · 5 închise” |
| Butoanele alertei | `POST /alerts/{id}/status` | Văzut / Echipă trimisă / Rezolvat / Alarmă falsă |
| Cadrul de la intrare al alertei | `GET /alerts/{id}/snapshot` (JPEG) | imaginea din cardul / detaliul alertei |
| Flux fără chenare și zone | `GET /video/{id}?overlay=0` | comutatorul „arată / ascunde chenarele” de pe camere |
| Alertă nouă sau schimbată, imediat | pe `/ws`: `type: "alert"`, `module: "alerts"` | cardul apare fără să aștepte următoarea citire |
| Starea sistemului | `GET /system` | „6/6 camere”, „Procesare live 78%” |

Din web se cer prin același domeniu, ca restul datelor: `engineUrl() + "/history"` etc.
(`/engine/history`, `/engine/history/:id`, `/engine/alerts`, `/engine/alerts/:id`,
`/engine/alerts/:id/status`, `/engine/alerts/:id/snapshot`, `/engine/system` sunt în rewrite-urile
din `web/next.config.ts`; `/engine/video/:id` exista deja și duce mai departe și `?overlay=0`).

Toate sunt publice, fără autentificare, ca `/state`. Imaginile nu vin niciodată în JSON sau pe
`/ws`: alerta are doar adresa cadrului ei (`snapshot_url`, vezi 2.2).

**De știut înainte de toate:**
- Engine-ul care rulează (repornit pe 12 dec, 17:47) are tot ce e descris aici.
- Totul stă doar în memorie: la repornirea engine-ului istoricul și alertele pornesc de la zero.
- **Alerte reale vin deocamdată doar de la zona interzisă** (`cam_restricted`, „Backstage”, zona
  `R1`): modulul `safety` are regula `restricted`. Căderea (`fall`), densitatea periculoasă,
  agitația și „cameră oprită” nu sunt făcute: nu trimite nimeni astfel de alerte.

---

## 1. Istoric pe zone: `GET /history`

Engine-ul adună pe minute metricile modulelor `crowd` și `toilets` (aceleași evenimente care
vin pe `/ws`). Un punct pe minut, de la cel mai vechi la cel mai nou; ultimul punct e minutul
curent, încă neterminat.

- `GET /history?minutes=60` → toate camerele. `minutes` implicit 60, cel mult 1440 (24 h);
  pentru „Azi” se cere numărul de minute de la miezul nopții.
- `GET /history/{camera_id}?minutes=60` → o singură cameră: aceleași câmpuri, dar în loc de
  `cameras` are `camera_id` și `zones` (zonă → serie). Cameră care nu e în `cameras.json` → 404.

```json
{
  "now": 1797093750.0,
  "current": 1797093720,
  "minutes": 3,
  "step_s": 60,
  "cameras": {
    "cam_crowd": {
      "C1": {
        "module": "crowd",
        "points": [
          { "t": 1797093600, "n": 12, "density": 0.216, "density_max": 0.221, "people": 38.0, "level": "green" },
          { "t": 1797093660, "n": 12, "density": 0.228, "density_max": 0.233, "people": 38.0, "level": "green" },
          { "t": 1797093720, "n": 6,  "density": 0.237, "density_max": 0.239, "people": 38.0, "level": "green" }
        ]
      }
    },
    "cam_queue_many": {
      "Q1": {
        "module": "toilets",
        "points": [
          { "t": 1797093600, "n": 12, "people": 13.0, "people_max": 13, "est_wait_min": 6.5, "served_per_min": 1.9, "departures": 1 },
          { "t": 1797093660, "n": 12, "people": 13.0, "people_max": 13, "est_wait_min": 7.1, "served_per_min": 1.9, "departures": 1 },
          { "t": 1797093720, "n": 6,  "people": 13.0, "people_max": 13, "est_wait_min": 7.5, "served_per_min": 1.9, "departures": 0 }
        ]
      }
    }
  }
}
```

| Câmp | Ce e |
|---|---|
| `now` | ora engine-ului (secunde epoch) |
| `current` | începutul minutului curent = `t` al ultimului punct |
| `minutes`, `step_s` | câte puncte are fiecare serie; pasul (60 s) |
| `cameras[cameră][zonă]` | seria unei zone; zona fără id are cheia `""` |
| `module` | `"crowd"` sau `"toilets"`: spune ce câmpuri au punctele |
| `t` | începutul minutului (secunde epoch, multiplu de 60) |
| `n` | câte măsurători au intrat în minut. **`n` = 0 → minut fără date, restul câmpurilor sunt `null`** (engine oprit, cameră oprită) |

Puncte `crowd`:

| Câmp | Ce e |
|---|---|
| `density` | densitatea medie pe minut, oameni/m² („cel puțin”, ca în eveniment) |
| `density_max` | cea mai mare valoare din minut |
| `people` | oameni văzuți în zonă, media pe minut |
| `level` | cel mai rău nivel din minut: `green` / `yellow` / `red` |

Puncte `toilets` (cozi):

| Câmp | Ce e |
|---|---|
| `people` | oameni la coadă, media pe minut |
| `people_max` | cei mai mulți din minut |
| `est_wait_min` | timpul estimat, media pe minut |
| `served_per_min` | ritmul de servire folosit de modul (netezit), media pe minut |
| `departures` | plecări numărate în minutul acela |

La cozile care nu numără plecări (Laziz, `count_departures` false) `est_wait_min`,
`served_per_min` și `departures` sunt `null`: acolo există doar `people`.

Lucruri de luat în seamă pe ecran:
- Istoricul începe când a pornit engine-ul: înainte de asta punctele au `n` = 0.
- Sursele sunt clipuri în buclă, deci curba se repetă cu perioada clipului (20–50 s); pe minut
  iese aproape dreaptă. Repornirea unei camere pune totalurile la zero, iar `departures` ține
  cont de asta (nu apare o valoare negativă).
- Minutul curent e incomplet: `departures` din ultimul punct e parțial.
- Variația „față de acum 10 min” și „Tendința” se calculează în web din puncte (engine-ul dă
  doar valorile).

---

## 2. Alerte: `GET /alerts`, `POST /alerts/{id}/status`

Engine-ul ține câte un rând pentru fiecare alertă trimisă de un modul (`type: "alert"`).

- `GET /alerts` → alertele de azi (de la miezul nopții, ora Mac-ului), cele mai noi primele,
  **cu tot cu cele închise**, plus numărătorile. Opțional: `?active=1` (doar cele neînchise;
  numărătorile rămân pe toată ziua), `?since=<secunde epoch>` (în loc de miezul nopții).
- `GET /alerts/{id}` → o singură alertă (404 dacă nu există).
- `POST /alerts/{id}/status` cu `{"status": "seen"}` → schimbă starea și întoarce alerta.
  Opțional `"by": "Organizator"` (cine a apăsat; apare în istoric). Stare necunoscută → 422,
  id necunoscut → 404. Aceeași stare trimisă de două ori nu adaugă un pas nou în istoric.

Stări (`status`) și butonul fiecăreia:

| `status` | `status_label` | Buton | Închide alerta |
|---|---|---|---|
| `new` | Nouă | (starea de la apariție) | nu |
| `seen` | Văzută | Văzut | nu |
| `team_sent` | Echipă trimisă | Echipă trimisă | nu |
| `resolved` | Rezolvată | Rezolvat | da |
| `false_alarm` | Alarmă falsă | Alarmă falsă | da |

Engine-ul nu impune ordinea: orice stare se poate pune din orice stare (și `new`, pentru
„anulează”).

Gravitate (`severity`) și tip (`kind`), implicit:

| `kind` | `kind_label` | `severity` | `severity_label` |
|---|---|---|---|
| `fall` | Cădere | `critical` | Critic |
| `restricted` | Zonă interzisă | `critical` | Critic |
| `crowd` | Densitate periculoasă | `warning` | Atenție |
| `agitation` | Agitație | `warning` | Atenție |
| `camera_down` | Cameră oprită | `info` | Info |
| altceva | chiar valoarea din `kind` | `warning` | Atenție |

Modulul poate trimite el `severity` (de exemplu `crowd` cu densitate roșie + agitație =
`critical`) și `kind_label`: acelea au prioritate.

```json
{
  "now": 1797093750.0,
  "since": 1797026400.0,
  "counts": {
    "total": 2, "active": 1, "closed": 1,
    "by_severity": { "critical": 2, "warning": 0, "info": 0 },
    "active_by_severity": { "critical": 1, "warning": 0, "info": 0 },
    "by_status": { "new": 1, "seen": 0, "team_sent": 0, "resolved": 1, "false_alarm": 0 }
  },
  "alerts": [
    {
      "id": "20261212-0002",
      "severity": "critical", "severity_label": "Critic",
      "kind": "fall", "kind_label": "Cădere",
      "module": "safety",
      "camera_id": "cam_fall", "camera_name": "Zona de relaxare",
      "zone_id": "Z1", "track_id": 27,
      "ts": 1797093729.0, "last_ts": 1797093749.0, "ended_ts": null,
      "ongoing": true, "duration_s": 27.4,
      "entries": 1, "last_entry_ts": 1797093729.0, "people_now": null,
      "status": "new", "status_label": "Nouă", "closed": false,
      "history": [ { "status": "new", "ts": 1797093729.0, "label": "Nouă" } ],
      "confidence": 0.83, "snapshot_id": "k3f9",
      "snapshot_url": "/alerts/20261212-0002/snapshot", "blurred": false, "events": 2,
      "data": { "kind": "fall", "track_id": 27, "duration_s": 27.4, "confidence": 0.83, "snapshot_id": "k3f9" }
    },
    {
      "id": "20261212-0001",
      "severity": "critical", "severity_label": "Critic",
      "kind": "restricted", "kind_label": "Zonă interzisă",
      "module": "safety",
      "camera_id": "cam_restricted", "camera_name": "Backstage",
      "zone_id": "R1", "track_id": 3,
      "ts": 1797093150.0, "last_ts": 1797093250.0, "ended_ts": 1797093250.0,
      "ongoing": false, "duration_s": 9.4,
      "entries": 24, "last_entry_ts": 1797093240.6, "people_now": 0,
      "status": "resolved", "status_label": "Rezolvată", "closed": true,
      "history": [
        { "status": "new", "ts": 1797093150.0, "label": "Nouă" },
        { "status": "seen", "ts": 1797093170.0, "label": "Văzută" },
        { "status": "resolved", "ts": 1797093250.0, "by": "Organizator", "label": "Rezolvată" }
      ],
      "confidence": 0.92, "snapshot_id": "p0c1",
      "snapshot_url": "/alerts/20261212-0001/snapshot", "blurred": false, "events": 120,
      "data": { "kind": "restricted", "event": "exit", "track_id": 24, "duration_s": 2.2, "confidence": 0.9, "people_in_zone": 0, "ended": true }
    }
  ]
}
```

| Câmp | Ce e |
|---|---|
| `id` | `AAAALLZZ-NNNN`, unic până la repornirea engine-ului |
| `severity`, `severity_label` | `critical` / `warning` / `info` și cuvântul de afișat |
| `kind`, `kind_label` | tipul și numele de afișat |
| `module` | modulul care a trimis-o (`safety`, `crowd`, …) |
| `camera_id`, `camera_name` | camera; numele e `public_name` (sau `name`) din `cameras.json` |
| `zone_id`, `track_id` | zona și omul urmărit (pot fi `null`) |
| `ts` | ora la care a apărut |
| `last_ts` | ultima dată când modulul a retrimis-o |
| `ended_ts` | când modulul a spus că s-a încheiat (`null` dacă n-a spus) |
| `ongoing` | „în desfășurare”: modulul a retrimis-o în ultimele 10 s și nu a spus că s-a încheiat |
| `duration_s` | cât durează situația: cât e în desfășurare crește la fiecare citire; apoi rămâne la ultima valoare. La zona interzisă: durata intrării de acum (sau a ultimei), nu de la prima intrare |
| `entries` | câte intrări a strâns alerta (zona interzisă, vezi 2.1); 1 la celelalte tipuri |
| `last_entry_ts` | ora ultimei intrări |
| `people_now` | câți oameni sunt acum în zonă (zona interzisă); `null` la celelalte tipuri |
| `status`, `status_label`, `closed` | starea; `closed` = `resolved` sau `false_alarm` |
| `history` | toate stările prin care a trecut, în ordine: `status`, `label`, `ts`, opțional `by` |
| `confidence` | cea mai mare încredere trimisă de modul (`null` dacă nu trimite) |
| `snapshot_url` | cadrul de la intrare: `engineUrl() + snapshot_url`; `null` dacă alerta nu are (vezi 2.2) |
| `blurred` | `true` / `false`: cadrul de la `snapshot_url` e blurat sau nu; `null` dacă nu are cadru |
| `snapshot_id` | ultima captură trimisă de modul, pentru `GET {engine}/ops/capture/{snapshot_id}` (doar de pe Mac sau cu `X-Ops-Key`); pentru ecrane se folosește `snapshot_url` |
| `events` | de câte ori a trimis-o modulul |
| `data` | ultimul `data` trimis de modul, întreg (praguri, densitate etc., dacă le trimite) |

`counts` (pe toate alertele de azi): `total` („7 azi”), `active` („Alerte active 2”), `closed`
(„5 închise”), `active_by_severity.critical` („1 critică”), `by_severity`, `by_status`.

### 2.1 Zona interzisă: o singură alertă pe zonă

Clipul rulează în buclă și oamenii intră în zonă de vreo 4 ori la fiecare 20 s. Ca lista să nu
se umple, alertele `restricted` se țin **pe zonă, nu pe om**:

- Cât timp zona are o alertă neînchisă (`new`, `seen` sau `team_sent`), fiecare intrare nouă doar
  o actualizează: `entries` crește, `last_entry_ts` e ora ultimei intrări, `people_now` = câți
  sunt acum în zonă, `duration_s` = de cât timp durează intrarea de acum. `ts` rămâne ora primei
  intrări, iar starea și istoricul nu se schimbă.
- După „Rezolvat” sau „Alarmă falsă”, **următoarea intrare** face o alertă nouă (`entries` = 1).
  Omul care era deja în zonă când s-a apăsat butonul nu redeschide nimic.
- `ongoing` = e cineva în zonă acum. Între intrări alerta rămâne deschisă, cu `ongoing` false și
  `people_now` 0.

Verificat pe engine-ul care rulează (12 dec, 17:50): o singură alertă, `entries` 19 → 24 peste
bucle; Văzut → Echipă trimisă → Rezolvat; după 2 s, la intrarea următoare, alerta `…-0002`.

Celelalte tipuri rămân pe om (doi oameni căzuți = două alerte).

### 2.2 Cadrul de la intrare: `GET /alerts/{id}/snapshot`

Fiecare alertă de zonă interzisă păstrează cadrul de la intrarea care a creat-o, cu zona și
chenarul omului desenate cu roșu (JPEG, 1280 px lățime, ~95 KB). Intrările următoare strânse în
aceeași alertă nu îl schimbă.

- În alertă: `snapshot_url` (`"/alerts/20261212-0001/snapshot"`, relativ la engine) și `blurred`.
  Pe ecran: `<img src={engineUrl() + alert.snapshot_url}>`. Dacă `snapshot_url` e `null`, alerta
  nu are cadru.
- Răspunsul are și antetul `X-Blurred: true | false` și `Cache-Control: private, max-age=3600`
  (cadrul unei alerte nu se schimbă). Alertă fără cadru sau necunoscută → 404.
- **`blurred`:** la clipurile sintetice (Blender: `cam_restricted`) e `false`, nu sunt oameni
  reali. La o cameră cu oameni reali (`blur_people` în `cameras.json`) modulul salvează cadrul
  **mereu blurat** (`true`), oricum ar fi comutatorul „Blur”. Dacă vreodată ar exista un cadru
  neblurat de la o astfel de cameră, endpoint-ul îl dă doar de pe Mac sau cu `X-Ops-Key` (403 altfel).

### Pe `/ws`

La fiecare alertă nouă, la fiecare schimbare de stare și, cât timp situația continuă, cel mult
o dată pe secundă, engine-ul trimite:

```json
{ "type": "alert", "module": "alerts", "camera_id": "cam_fall", "zone_id": "Z1",
  "ts": 1797093749.2, "data": { "id": "20261212-0002", "status": "new", "...": "alerta întreagă, ca în GET /alerts" } }
```

Evenimentul original al modulului (`module: "safety"`) vine în continuare, neschimbat. Pentru
listă se folosește doar cel cu `module: "alerts"` (are `id` și stare). Alertele nu apar în
`/state`; un ecran deschis mai târziu le ia din `GET /alerts`.

### Ce trimite un modul ca să apară o alertă

Orice `emit("alert", zone_id, data)` dintr-un modul intră în listă. Din `data` se citesc:

| Câmp în `data` | Obligatoriu | Ce face |
|---|---|---|
| `kind` | da | tipul (`fall`, `restricted`, `crowd`, `agitation`, `camera_down`) |
| `event` | nu | `entry` / `update` / `exit` (zona interzisă): `entry` numără o intrare; după închidere doar `entry` face o alertă nouă |
| `track_id` | nu | omul; intră în cheia incidentului |
| `duration_s` | nu | de cât timp durează (altfel se calculează din ore) |
| `confidence` | nu | încrederea |
| `snapshot` | nu | captura (data URL); `bus` o scoate din eveniment, iar alerta o păstrează pentru `/alerts/{id}/snapshot` |
| `blurred` | nu | captura e blurată (`true` / `false`) |
| `ended: true` | nu | situația s-a încheiat (alerta nu mai e „în desfășurare”) |
| `severity`, `kind_label` | nu | altă gravitate / alt nume decât cele implicite |
| `alert_key` | nu | cheia incidentului, dacă cea implicită nu e bună |

Același incident = aceeași cheie (modul, cameră, zonă, `kind`, `track_id`). Dacă modulul
retrimite alerta cu aceeași cheie la cel mult 60 s de la ultima, se actualizează rândul
existent (durata, captura); nu apare o alertă nouă. Peste 60 s, sau după `ended`, e alertă nouă.
Ca durata să crească pe ecran („21 s · în desfășurare”), modulul retrimite alerta la câteva
secunde cât timp situația continuă.

Încă nu trimite nimeni `camera_down` (ar fi o regulă nouă în engine; nu e făcută).

Modulul `safety` trimite și o metrică pe zona interzisă (în `/state` și pe `/ws`, `module: "safety"`):
`{ "people": 2, "ids": [4, 7], "intruders": 2, "entries_total": 36, "restricted_seconds": 1.0 }`
(`people` = oameni în zonă acum, `intruders` = câți au trecut de prag, `entries_total` = intrări
de la pornirea camerei).

---

## 3. Starea sistemului: `GET /system`

```json
{
  "ts": 1797093750.0,
  "cameras_total": 3,
  "cameras_running": 2,
  "load_pct": 88,
  "cameras": [
    { "id": "cam_queue_many", "name": "Coadă (multă lume)", "public_name": "Toalete A", "running": true,
      "error": null, "fps": 9.6, "fps_target": 10.0, "load_pct": 96, "people": 14 },
    { "id": "cam_crowd", "name": "Mulțime", "public_name": "Scena principală", "running": true,
      "error": null, "fps": 7.9, "fps_target": 10.0, "load_pct": 79, "people": 91 },
    { "id": "cam_fall", "name": "Cădere", "public_name": null, "running": false,
      "error": "sursa nu se deschide", "fps": 0.0, "fps_target": 10.0, "load_pct": null, "people": 0 }
  ]
}
```

| Câmp | Ce e |
|---|---|
| `cameras_total` | camerele pornite de engine (acum 5: `cam_queue_demo`, `cam_queue_many`, `cam_booth`, `cam_crowd`, `cam_restricted`), nu toate din `cameras.json` |
| `cameras_running` | câte merg acum (fără eroare) → „2/3 camere” |
| `load_pct` | „Procesare live”: media pe camerele care merg a `cameras[].load_pct`; `null` dacă nu merge niciuna |
| `cameras[].fps` | cadrele pe secundă procesate real (același `proc_fps` din evenimentele `camera`) |
| `cameras[].fps_target` | ținta din configurare (`proc_fps`, implicit 10) |
| `cameras[].load_pct` | `fps` ÷ `fps_target`, în procente, cel mult 100; `null` la o cameră oprită |
| `cameras[].running`, `error` | merge / textul erorii |
| `cameras[].people` | oameni în cadru acum |

**Atenție la sens:** `load_pct` e cât din ritmul cerut reușește engine-ul să țină
(100 = ține pasul cu toate camerele; 80 = procesează 8 cadre din 10). Nu e încărcarea
procesorului: o valoare mai mare e mai bună.

---

## 4. Flux fără chenare: `GET /video/{id}?overlay=0`

- `/video/{id}` (implicit, neschimbat): MJPEG cu chenare, ID-uri, zone și contorul din colț.
- `/video/{id}?overlay=0`: aceeași imagine, **fără niciun desen**. Același format (MJPEG, 1280 px),
  deci merge în același `<img>`: `<img src={engineUrl() + "/video/" + id + "?overlay=0"}>`.
- Blurul nu ține de desen: la o cameră cu „Blur” pornit, și imaginea fără chenare e blurată.
- Prin link-ul public, regulile rămân: `/engine/video/<cameră cu oameni reali>` e blocat și cu
  `?overlay=0`.
- Engine-ul pregătește cadrul fără desen doar cât timp îl cere cineva; la două secunde după ce
  s-a închis ultimul privitor nu mai costă nimic.

## 5. Versiunea „replay” (site-ul static, fără engine)

`engine/tools/record_replay.py` salvează acum și răspunsurile la `/history`, `/alerts` și
`/system` în `web/public/replay/` (dacă engine-ul care rulează le are). În `web/lib/replay.ts`:

```ts
import { REPLAY, replayGet, replayPost } from "@/lib/replay";

const body = REPLAY ? await replayGet<History>("/history?minutes=60")
                    : await fetch(engineUrl() + "/history?minutes=60").then((r) => r.json());
const alert = REPLAY ? await replayPost<Alert>(`/alerts/${id}/status`, { status: "seen" })
                     : /* POST la engine */;
```

- `replayGet(path)` răspunde ca engine-ul la `/history`, `/history/{cameră}`, `/alerts`,
  `/alerts/{id}`, `/system`, cu orele mutate în prezent. Aruncă o eroare dacă fișierul nu a
  fost înregistrat (ca un 404).
- `replayPost("/alerts/{id}/status", {status})` ține schimbarea doar în fila deschisă
  (`sessionStorage`): nu există server. Numărătorile din `replayGet("/alerts")` țin cont de ea.
- Alertele de pe `/ws` (`module: "alerts"`) vin și în replay, prin magazinul comun, ca restul
  evenimentelor, cu starea aleasă în filă.
- Cadrul alertei: înregistrarea salvează `/alerts/{id}/snapshot` în
  `replay/alert-snapshots/<id>.jpg`, iar în replay `snapshot_url` e deja schimbat în
  `/alert-snapshots/<id>.jpg`, deci `engineUrl() + alert.snapshot_url` merge la fel.
- `?overlay=0` nu are efect în replay: există un singur video înregistrat pe cameră, cel cu chenare.

Fișierele apar la următoarea rulare a `record_replay.py`; până atunci, în replay istoricul,
alertele și starea sistemului lipsesc.

---

## 6. Fișiere

- `engine/history.py`, `engine/alerts.py`, `engine/system.py`: logica (doar ascultă evenimentele).
- `engine/modules/safety.py`: regula de zonă interzisă și cadrul de la intrare
  (evaluare: `engine/.venv/bin/python -m engine.tools.eval_safety`).
- `engine/pipeline.py`: cadrul fără desen pentru `?overlay=0`.
- `engine/bus.py`: `bus.listen(fn)` (fiecare eveniment publicat ajunge și la `fn`).
- `engine/server.py`: endpoint-urile de mai sus.
- `engine/tests/test_data.py`, `engine/tests/test_safety.py`:
  `engine/.venv/bin/python -m engine.tests.test_data` și `... -m engine.tests.test_safety`.
- `web/next.config.ts`: rewrite-urile `/engine/...`; `web/lib/replay.ts`: `replayGet`, `replayPost`.
