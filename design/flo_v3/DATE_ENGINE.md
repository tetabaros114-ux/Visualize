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

---

## 7. Modul LIVE pe Netlify (contract pentru tab 2, 12 dec 19:10)

Site-ul static de pe `https://visualize-demo.netlify.app` vorbește direct cu engine-ul de pe Mac,
printr-un tunel Cloudflare spre `127.0.0.1:8000`. Video-ul NU vine prin tunel: browserul redă clipul
sursă de pe Netlify și desenează peste el chenarele primite pe `/ws`.

### 7.1 De unde află site-ul adresa engine-ului

`GET /live.json` (pe site, `Cache-Control: no-store`; îl scrie `scripts/public_live.sh`):

```json
{ "engine": "https://exemplu-de-nume.trycloudflare.com",
  "ws": "wss://exemplu-de-nume.trycloudflare.com/ws?frames=1",
  "updated": "2026-12-12T19:40:00+02:00" }
```

Lipsește fișierul, `engine` e `null` sau engine-ul nu răspunde → modul **Înregistrare** (replay).
Toate căile de mai sus (`/state`, `/cameras`, `/history`, `/alerts`, `/system`, `/blur`) se cer la
`{engine}/...`; CORS e deschis doar pentru `https://visualize-demo.netlify.app` și `http://localhost:*`.

### 7.2 Clipurile sursă (pe site)

`GET /clips/index.json` și `GET /clips/<camera_id>.mp4` (H.264, fără sunet, cadru-cheie la 1 s):

```json
{ "cameras": { "cam_restricted": { "url": "/clips/cam_restricted.mp4", "duration_s": 20.0, "fps": 24,
    "width": 1280, "height": 720, "frame_size": [1920, 1080], "blurred": false } } }
```

Clipul începe exact unde începe bucla engine-ului și are aceeași durată: secunda `t_clip` din
mesajele `frame` = `video.currentTime`. `frame_size` = pixelii în care sunt chenarele și zonele.
La `cam_queue_demo` (oameni reali) `blurred` e `true`: blurul e deja în clip.

### 7.3 WebSocket: `{ws}` = `wss://…/ws?frames=1` (opțional `&cameras=cam_a,cam_b`)

Fără `frames=1`, `/ws` e exact ca până acum. Cu `frames=1` vin, în ordine:
1. starea curentă (aceleași evenimente ca pe `/state`), ca până acum;
2. câte un mesaj `scene` pentru fiecare cameră pornită (zonele; vine din nou doar dacă se schimbă);
3. apoi tot ce se întâmplă: evenimentele obișnuite + un mesaj `frame` pentru fiecare cadru procesat
   (~10 pe secundă pe cameră). `cameras=` filtrează doar `scene` și `frame`.

**`scene`** (o dată la conectare, pe cameră):

```json
{ "type": "scene", "module": "live", "camera_id": "cam_queue_many", "zone_id": null, "ts": 1797096000.12,
  "data": {
    "w": 1920, "h": 1080,
    "clip": { "url": "/clips/cam_queue_many.mp4", "start_s": 0, "end_s": null, "fps": 24.0 },
    "zones": [ { "id": "Q1", "type": "queue", "polygon": [[412, 300], [640, 300], [900, 1010], [380, 1010]] } ],
    "lines": [ { "id": "Q1_served", "type": "service_line", "points": [[430, 310], [630, 310]],
                 "in_direction": "up", "zone": "Q1" } ],
    "tracked": true,
    "blur_people": null } }
```

- `w`, `h`: mărimea cadrului procesat; zonele, liniile și chenarele sunt în acești pixeli.
- `tracked`: `false` la camera de mulțime (detecții fără ID).
- `blur_people`: `"heads"` la camerele cu oameni reali, altfel `null`.

**`frame`** (la fiecare cadru procesat):

```json
{ "type": "frame", "module": "live", "camera_id": "cam_queue_many", "zone_id": null, "ts": 1797096001.47,
  "data": {
    "t_clip": 12.375, "gen": 7, "seq": 4211, "w": 1920, "h": 1080,
    "boxes": [ [12, 512, 300, 598, 541], [15, 640, 322, 731, 590] ],
    "tentative": [ [900, 410, 960, 560] ],
    "blur": [ [505, 276, 605, 372] ],
    "blur_on": false } }
```

- `t_clip`: secunda din clipul publicat (de la începutul buclei) a cadrului pe care sunt chenarele.
- `gen`: crește la fiecare buclă a clipului și la repornirea camerei (`t_clip` o ia de la 0).
- `seq`: numărul cadrului procesat (crește mereu; un salt = cadre aruncate pentru un client lent).
- `boxes`: `[id, x1, y1, x2, y2]`, oamenii confirmați (cei cu chenar colorat și `#id` în flux);
  `id` e `null` la camerele fără tracking. `tentative`: `[x1, y1, x2, y2]`, oameni încă neconfirmați (gri).
- `blur`: `[x1, y1, x2, y2]`, dreptunghiurile capetelor pe care engine-ul ar pune blur (doar la
  camerele cu `blur_people`; vin și când comutatorul e oprit). `blur_on`: starea comutatorului.

**Sincronizare:** ținta e `video.currentTime ≈ t_clip + (acum − momentul primirii mesajului)`;
abatere peste ~0,25 s → `video.currentTime = ținta`. Se desenează chenarele ultimului `frame` al camerei.

**Semn de viață:** cu `frames=1` vin cel puțin ~10 mesaje pe secundă pentru fiecare cameră pornită.
Niciun mesaj timp de 2 s (sau socket închis) = legătura a căzut → treci pe Înregistrare.

**Măsurat prin tunel (12 dec, 19:22):** un vizitator primește ~47 de mesaje `frame` pe secundă (5
camere), ~53 KB/s necomprimat (~11 KB/s cu compresia WebSocket-ului); întârzierea e de obicei
~60 ms, dar mesajele pot veni și în rafale, cu până la ~1 s întârziere. De aceea: desenează doar
ultimul `frame` al fiecărei camere și calculează ținta de sincronizare din cea mai mică întârziere
văzută în ultimele secunde, nu din fiecare mesaj în parte. Cu 5 vizitatori simultan, camerele au
rămas la 9,3–9,8 cadre/s (ca fără vizitatori).

### 7.4 Ce merge prin tunel

- citire: `GET /cameras`, `/state`, `/history`, `/history/{id}`, `/alerts`, `/alerts/{id}`,
  `/alerts/{id}/snapshot`, `/system`, `/blur` și `/ws`;
- o singură scriere: `POST /alerts/{id}/status`, cel mult 10 pe minut pe adresă IP (peste: `429`,
  cu `Retry-After`);
- orice altceva dă `403`: `/video`, `/frame`, `/zones`, `/ops/capture`, `POST /blur`,
  `POST /cameras/{id}/restart`. În modul LIVE, „Repornește demo-ul” și comutatorul „Blur” nu au
  cum să schimbe engine-ul: ascunde-le sau lasă-le doar local.
- WebSocket-ul se deschide doar cu `Origin` = site-ul Netlify sau localhost.

### 7.5 Cum se pornește și ce e pus acum (12 dec, 19:24)

- Engine-ul ascultă doar pe `127.0.0.1:8000` (repornit o singură dată, la 19:14; istoricul pe minut
  a fost păstrat peste repornire, alertele au pornit de la zero).
- `scripts/public_live.sh`: verifică engine-ul, pornește tunelul (sau îl refolosește), verifică din
  exterior (citire 200, `/video` 403, scriere 403, CORS, mesaje `frame` pe `/ws`), scrie adresa în
  `/live.json` pe site (deploy doar dacă s-a schimbat), ține Mac-ul treaz și afișează „LIVE OK”.
  `--stop` oprește tunelul, `--status` arată adresa. Publică folderul `web/out-replay`.
- `engine/.venv/bin/python -m engine.tools.export_clips`: scrie `web/public/clips/` (clipurile de la
  7.2 și `index.json`); intră în build prin `web/scripts/build-replay.sh`.
- Pe site sunt deja `/live.json` și `/clips/` (5 clipuri, 2,3–4,1 MB fiecare), lângă build-ul de
  rezervă (Înregistrare) publicat la 19:10. Lipsește doar codul paginilor pentru modul LIVE.
- Teste: `engine/.venv/bin/python -m engine.tests.test_live`.

## 8. Cazuri: evaluările pe scenarii, pentru pagina „Cazuri de utilizare” (13 dec)

`engine/.venv/bin/python -m engine.tools.eval_all [scenariu ...] [--no-video]` rulează fiecare scenariu
care are „adevăr” (clipurile Blender din `data/sintetic/`) prin același `Processor` ca serverul și scrie:

- `data/evals/index.json`: lista scenariilor evaluate (ordinea = ordinea de pe pagină);
- `data/evals/<scenariu>.json`: ce spune adevărul, ce a găsit engine-ul, diferența;
- `web/public/cazuri/<scenariu>.mp4`: clipul adnotat de engine (zone, chenare, ID-uri), cu o bandă jos
  „ADEVAR / ENGINE” și evenimentele engine-ului sus; H.264, 1280×720, 12 cadre/s, 20 s, 3–5 MB
  (limita e 20 MB). **Nu intră în git** (`*.mp4`), ca `/clips`: se reface cu comanda de mai sus.

JSON-urile intră în git (doar cifre). Pagina le citește la build; după o evaluare nouă e nevoie de un build nou.

**Timp:** clipurile sunt animate la 24 de cadre/s (480 de cadre = 20 s de scenă), dar MP4-urile sursă
sunt scrise la 30 de cadre/s (16 s). Toți timpii din JSON (`time_s`) sunt **secunde de scenă** (ca în
adevăr), iar `frames` sunt numere de cadru din clip (cadrul 1 = 0 s; cadrul = 1 + secunda × 24).
Video-ul adnotat rulează la viteza scenei (20 s), deci `time_s` = `video.currentTime`.

### 8.1 `index.json`

```json
{ "generated_at": 1797114954,
  "cases": [
    { "id": "toilets_queue_few", "file": "toilets_queue_few.json", "case": 1,
      "camera_id": "cam_queue_few", "passed": true, "title": "Toalete, coadă scurtă",
      "video": "/cazuri/toilets_queue_few.mp4", "features": [] } ] }
```

Scenarii (`id` → `case`, `camera_id`): `toilets_queue_few` → 1, `cam_queue_few` · `toilets_queue_many` → 2,
`cam_queue_many` · `booth_busy` → 3, `cam_booth` · `restricted_backstage` → 4, `cam_restricted` ·
`fall_yes_plaza` → 5, `cam_fall` · `fall_no_plaza` → 6, `cam_fall_no` · `crowd_surge` → 7, `cam_surge` ·
`real_footage` → 8, `cam_queue_demo` (filmări reale, vezi 8.5).
Un scenariu care lipsește din `index.json` nu a fost încă evaluat (pe pagină: „În lucru”).

### 8.2 `<scenariu>.json`

```json
{ "id": "booth_busy", "case": 3, "camera_id": "cam_booth", "title": "Standul unui sponsor",
  "passed": true,
  "summary": "Oameni trec prin fața standului, unii se opresc, câțiva intră. …",
  "outputs":  [ { "label": "trec", "value": 25 }, { "label": "se opresc", "value": 10 },
                { "label": "intră", "value": 5 }, { "label": "timp mediu la stand", "value": 8.8, "unit": "s" } ],
  "accuracy": [ { "label": "trecători", "engine": 25, "truth": 27 },
                { "label": "alarme false", "value": 0 } ],
  "features": [ { "id": "abandon", "label": "Renunțare la coadă", "active": true, "passed": true,
                  "target": "1 din 1", "result": "1 găsite, 1 în adevăr" } ],
  "note": "limita cunoscută, o propoziție (sau null)",
  "video": "/cazuri/booth_busy.mp4",
  "video_info": { "mb": 4.54, "fps": 12.0, "frames": 240, "width": 1280, "height": 720, "duration_s": 20.0 },
  "clip": { "file": "data/sintetic/booth_busy/booth_busy.mp4", "width": 1920, "height": 1080,
            "fps_file": 30.0, "frames": 480, "duration_file_s": 16.0, "fps_scene": 24.0,
            "duration_scene_s": 20.0, "processed_frames": 240, "processed_every": 2 },
  "truth": { }, "engine": { }, "diff": { },
  "series": { "label": "oameni la coadă", "columns": ["time_s", "truth", "engine", "yolo"], "points": [[0.0, 0, 0, 0]] },
  "generated_at": 1797114954 }
```

- `passed`: `false` = scenariul nu trece evaluarea (pe pagină „În lucru”, fără cifre). La scenariile vechi e
  `true` chiar dacă o cifră are o abatere cunoscută: abaterea e în `accuracy` și în `note`.
- `outputs` („Ce scoate VISUALIZE”): 2–4 cifre, `{label, value, unit?, at_least?}`; `value` poate fi `null`.
- `accuracy` („Cât de precis”): fie `{label, engine, truth}` („4 din 4”), fie `{label, value}` („alarme false 0”).
- `features`: funcțiile noi legate de scenariu. `active: false` = funcția nu a trecut evaluarea și e oprită în
  engine (pe pagină „În lucru: <label>”); `passed` = ținta atinsă pe acest scenariu; `target`, `result` = text.
- `truth`, `engine`, `diff`: detaliile evaluării, altele la fiecare scenariu (cadre, momente, ID-urile din
  adevăr); sunt pentru cine vrea să le arate, pagina se poate descurca fără ele.
- `series` (opțional): o serie în timp adevăr / engine, pentru un grafic mic.
- `partial` (doar la `crowd_surge`): `null` când clipul e întreg; `{covered_s, of_s, frames, of_frames}` cât
  evaluarea e făcută pe clipul parțial (randarea nu e gata). Atunci `note` începe cu „Evaluare pe clipul
  parțial: primele 11 s din 20…”, iar video-ul are 11 s. Partea calmă și valul sunt întregi în primele 11 s.

### 8.3 Ce se verifică la fiecare

| Scenariu | Adevăr | Ce compară `eval_all` |
|---|---|---|
| `toilets_queue_few` | 4 treceri ale liniei de servire, 5 sosiri, cel mult 3 la coadă | plecările `toilets`, trecerile liniei `Q1_entry`, cifra afișată |
| `toilets_queue_many` | 3 serviți, 1 renunțare, 2 sosiri, 16 → 14 la coadă | la fel + renunțările |
| `booth_busy` | 27 de trecători (17 + 10), 10 opriri, 5 intrări | pâlnia `booth`; sensul fiecărui trecător din track-uri |
| `restricted_backstage` | 4 intrări (K1, K4, K5, K6); K2, K3 nu intră; cel mult 3 în zonă | alertele `safety`, potrivite cu omul din adevăr după chenar |
| `fall_yes_plaza` / `fall_no_plaza` | 3 căderi a câte 12 s / 9 oameni în posturi joase, zero alerte | alertele de cădere |
| `crowd_surge` | densitatea pe cadru (`count_per_frame.csv`), valul între 6 și 11 s | densitatea pe jumătăți, alerta „val în mulțime” |
| `real_footage` | coada reală: 14–17 oameni, numărați de mână de Luca în 21 de momente; intersecția: fără numărătoare pe tot cadrul | cifra afișată la coadă față de numărătoare; ce vede engine-ul în intersecție; blurul din video, pe cifre |

### 8.4 Funcțiile noi din 13 dec: ce trimite engine-ul (aditiv; implicit oprite, se pornesc din `params`)

`features[].id` din JSON-urile de mai sus: `abandon` (renunțare la coadă), `fall` (cădere), `surge` (val în
mulțime), `density_halves` (densitate pe jumătăți). Camerele noi `cam_fall_no` și `cam_surge` au `demo: false`
și nu sunt în setul live; nici `cam_fall` nu rulează live acum.

**Renunțarea la coadă** (`toilets`, `count_abandon: true`; pornită pe `cam_queue_few` și `cam_queue_many`).
Metrica `toilets` a zonei primește trei câmpuri (`null` când funcția e oprită):

```json
{ "abandoned_total": 1, "abandon_rate": 0.33,
  "last_abandon": { "track_id": 23, "t": 17.0, "waited_s": 14.8 } }
```

`abandon_rate` = renunțări / (renunțări + plecări). La fiecare renunțare pleacă și un eveniment separat, sub alt
modul, ca paginile care parcurg evenimentele `toilets` să nu-l ia drept stare a cozii:

```json
{ "type": "metric", "module": "queue_events", "camera_id": "cam_queue_many", "zone_id": "Q1",
  "data": { "kind": "abandon", "track_id": 23, "t": 17.0, "waited_s": 14.8, "abandoned_total": 1, "abandon_rate": 0.33 } }
```

**Căderea** (`safety`, `fall_detect: true`; pornită în `config/zones/cam_fall.json`, deci pe `cam_fall` și
`cam_fall_no`). Alertă `type: "alert"`, `module: "safety"`, `zone_id` = zona în care e omul (sau `null`):

```json
{ "kind": "fall", "event": "entry", "track_id": 2, "duration_s": 3.0, "threshold_s": 3.0,
  "confidence": 0.86, "torso_deg": 9, "assisted": false, "severity": "critical",
  "snapshot": "data:image/jpeg;base64,…", "blurred": false }
```

`event`: `entry` (o dată, cu captură), `update` (la 2 s și când se schimbă `assisted`), `exit` cu `ended: true`
(omul nu mai e văzut la orizontală de 2 s). **`assisted: true`** = alt om stă la mai puțin de 1 m de el de cel
puțin 2 s; atunci `severity` e `"warning"`, iar rândul din `GET /alerts` își schimbă gravitatea pe loc (aceeași
alertă, nu una nouă). `track_id` e numărul omului căzut dat de modul, nu ID-ul din flux. Alerta e pe om: într-un
clip rulat în buclă, fiecare buclă face alerte noi. Pe lângă alerte, la 0,5 s pleacă o metrică `safety` cu
`zone_id: null`: `{ "kind": "fall", "down_now": 2, "alerted_now": 2, "assisted_now": 1, "falls_total": 3,
"fall_seconds": 3.0 }` (paginile care parcurg metricile `safety` pe zone o pot sări după `kind`).

**Valul în mulțime** (`crowd`, `surge_detect: true`; camera `cam_surge`, zonele `front_half` și `back_half`).
Metrica `crowd` a zonei primește, doar pe camerele cu funcția pornită:

```json
{ "motion": { "speed": 0.21, "coherence": 0.59, "direction_deg": 37, "direction": "față-dreapta" },
  "surge": true, "surge_speed": 0.16, "surges_total": 1 }
```

`speed` = viteza comună a zonei (m/s pe sol, aproximativ), `coherence` 0–1, `direction_deg`: 0 = spre dreapta,
90 = dinspre cameră; `direction` = numele direcției (pe `cam_surge`: „față” = spre scenă, „spate” = spre cameră).
`motion` e `null` până la al doilea cadru. Alerta (`type: "alert"`, `module: "crowd"`, `zone_id` = zona):

```json
{ "kind": "surge", "event": "entry", "duration_s": 0.5, "speed": 0.2, "peak_speed": 0.2, "coherence": 0.52,
  "direction_deg": 29, "direction": "față-dreapta", "threshold": 0.16, "confidence": 0.62,
  "density": 4.34, "level": "yellow", "severity": "critical", "snapshot": "data:image/jpeg;base64,…", "blurred": false }
```

`event`: `entry`, `update` (la 2 s, cât valul ține), `exit` cu `ended: true`. În `GET /alerts`: `kind: "surge"`,
`kind_label: "Val în mulțime"`, `severity: "critical"`, **o singură alertă deschisă pe zonă** (ca la zona
interzisă: fiecare val nou doar o actualizează, `entries` crește; după „Rezolvat” / „Alarmă falsă”, valul următor
face una nouă). `density` și `level` sunt „cel puțin”, ca în metrica zonei.

`series` din `crowd_surge.json` are șase coloane: `time_s`, `truth_front`, `engine_front`, `truth_back`,
`engine_back` (oameni/m²) și `motion_speed` (m/s, cea mai mare dintre cele două zone).

### 8.5 Cazul 8, `real_footage`: aceleași reguli pe filmări reale

Nu e un clip Blender, deci are câteva câmpuri altfel (restul e ca la 8.2; `outputs`, `accuracy`, `note`,
`summary`, `passed` și `video` se citesc la fel):

- **Coada de la local** rulează pe `cam_queue_real` (filmarea brută, secundele 610–821, micșorată la 1080p, cu
  detectorul și memoria din `cameras.json` / zone), exact ca `exp_queue_count --verify`. Adevărul e numărătoarea
  de mână a lui Luca din `data/ground_truth.json`: `truth.queue` = `{counted_by, interval_s, moments,
  people_mean, people_min, people_max, per_moment, departures_total}`; `engine.queue` = `{camera_id, model,
  imgsz, people_memory_s, rate_source, shown_mean, yolo_now_mean, per_moment, accuracy, mean_error,
  departures_shown: false}` (`accuracy` = 1 − eroarea medie / media numărată de mână). Plecările și timpul
  estimat nu se afișează la coada asta (`rate_source: "off"`).
- **Intersecția** rulează pe `cam_crowd` cu setările din demo; cifrele sunt de pe bucla 25–30,6 s:
  `engine.crowd` = `{camera_id, zone_id, interval_s, people_mean, people_min, people_max, density_mean,
  area_m2, levels}`. Nu există numărătoare de mână pe tot cadrul: `truth.crowd.crop` = un decupaj numărat de
  mână (`heads_by_hand`, `yolo`).
- `clip` are două părți (`clip.queue`, `clip.crowd`), fiecare cu mărimea, fps-ul, intervalul și cadrele procesate.
- `series`: `["time_s", "truth", "engine"]`, câte un punct la 10 s (cele 21 de momente numărate de mână;
  `time_s` e față de primul moment, NU timpul din video).
- **Video-ul** (`/cazuri/real_footage.mp4`, 1280×720, 12 cadre/s): 30 s din coadă, **cu blurul engine-ului în el**,
  apoi intersecția (9,6 s); `video_info.parts` = `[{what, from_s, to_s}]`, `video_info.blurred: true`.
  Timpul din video nu e timpul din `series`.
- **Blurul se verifică pe cifre** la fiecare cadru al cozii care intră în video (`engine.blur_check`): claritatea
  (varianța Laplacianului) din dreptunghiul fiecărui cap, în cadrul blurat față de sursă. Dacă 95% din capete nu
  sunt sub `limit` (0,1 din claritatea lor din sursă), dacă cel mai clar cap de după blur trece de 0,1 din
  claritatea mediană a capetelor din sursă (`sharpest_head_after_blur_vs_source_median`) sau dacă un singur cadru
  a ieșit fără blur, **video-ul nu se scrie**, `video` e `null` și `passed` e `false` (pe pagină „În lucru”).
- **Credit:** sursa fiecărei părți e scrisă mic în video, dreapta-sus (din `credit` din `cameras.json`); e și în
  `clip.crowd.credit`. Clipul intersecției e CC BY-SA 4.0 (Basile Morin, Wikimedia Commons): creditul trebuie să
  rămână vizibil lângă video.
