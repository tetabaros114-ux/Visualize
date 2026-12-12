# Ce filmăm și cum notăm cifrele reale (actualizat 7 dec)

Parcarea și ieșirile au fost scoase din proiect (8 dec). Filmăm doar ce se joacă live în demo. Densitatea mulțimii o arătăm pe clipul `shibuya_crossing.webm`, pe care îl avem deja.

## Reguli
- **Doar cu oameni care și-au dat acordul** (echipa, prieteni). Nu filmăm străini pe stradă sau în magazine (Art. 10.2 din regulament). Coada se joacă, nu se filmează una reală.
- **Telefonul sus, la ~2 m, înclinat în jos**, nemișcat (trepied sau sprijinit), orizontal. Din lateral, la nivelul ochilor, YOLO prinde doar ~65% din oamenii dintr-o coadă (testat pe 7 dec).
- Tot corpul trebuie să intre în cadru, inclusiv picioarele (după poziția picioarelor știm în ce zonă e omul).
- Fiecare clip are 1–2 minute. Fișierele merg în `HackStage/date/<folder>/`, cu numele = id-ul din tabel.
- Ideal, filmăm direct pe scena din `plan/zone/scena_live.png`, cu benzile lipite pe jos.

| id clip | Folder | Ce se joacă | Ce numărăm de mână |
|---|---|---|---|
| queue | coada | 4–6 oameni stau la coadă în culoarul din bandă; din când în când primul „intră” (trece de scaun) și altul vine la final | oameni serviți (treceri de scaun), cea mai lungă coadă |
| booth | stand | unii trec pe lângă masă, unii se opresc ≥4 s, unii vin la masă ≥2 s | trecători, opriri, intrări |
| fall_yes | cadere | cineva cade și rămâne jos ~10 s | secunda căderii |
| fall_no | cadere | cineva se așază pe jos, se apleacă, se ghemuiește, își leagă șireturile | nicio alertă așteptată |
| line_cross | linie | o persoană intră în zona interzisă, alta merge pe lângă, alta se oprește înainte de bandă | intrări reale în zonă |
| agitation | linie | toată echipa stă ~20 s liniștită în mijlocul scenei, apoi fuge brusc în direcții diferite; o dată și doar mers normal, ca test că NU apare alertă | secunda în care încep să fugă |
| scene_full | linie | toată scena dintr-o dată, în ordinea din pitch: coadă → stand → zona interzisă → cădere → agitație | toate de mai sus |

`scene_full` e și clipul de rezervă pentru demo dacă pică camera live.

## Șablon `data/ground_truth.json`
Completați după ce filmați (cifrele de mai jos sunt doar exemplu de format):
```json
{
  "queue":      { "people_served": 5, "max_queue_people": 6 },
  "booth":      { "passersby": 12, "stopped": 4, "entered": 2 },
  "fall_yes":   { "fall_at_s": [23.0] },
  "fall_no":    { "fall_at_s": [] },
  "line_cross": { "crossings": 1 },
  "agitation":  { "agitation_at_s": [22.0], "calm_walk_alerts": 0 },
  "scene_full": { "people_served": 2, "passersby": 3, "stopped": 1, "entered": 1, "crossings": 1, "fall_at_s": [70.0] }
}
```

## Clipuri publice deja descărcate (doar pentru test)
Vezi `date/CREDITE_si_LICENTE.md`.
