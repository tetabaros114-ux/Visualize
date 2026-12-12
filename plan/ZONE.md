# Zone desenate pe cadre (7 dec, actualizat 8 dec)

Parcarea și ieșirile au fost scoase pe 8 dec, așa că zonele lor nu se mai folosesc. A rămas standul (clipurile CAVIAR). Zonele pentru camera live și pentru mulțime se desenează pe 12 dec, în `/admin`.

Coordonatele sunt în pixeli, la rezoluția originală a clipului. Pe 12 dec se copiază în `config/zones/<camera_id>.json` după schema din `CLAUDE.md`. Imaginile cu zonele sunt în `plan/zone/`.

## `cam_booth_test` — standul (test pe clipurile CAVIAR)

Clipuri: `date/stand/OneStopMoveEnter1front.mpg + ThreePastShop1front.mpg` · 384×288 · imagine: `zone/stand_zone_caviar.jpg`

| Zonă | Tip | Poligon (px) | Regulă |
|---|---|---|---|
| inside | inside | `[[215,86], [330,86], [330,132], [215,132]]` | intrare dacă stă > 2 s |
| front | front | `[[54,132], [338,132], [338,153], [54,153]]` | oprire dacă stă > 4 s |
| corridor | corridor | `[[15,153], [372,153], [372,190], [15,190]]` | trecător |

- Rezultatul corect e știut: în OneStopMoveEnter o persoană se oprește și intră; în ThreePastShop trec 3 oameni. Bun ca test pentru modulul `booth`.
- Atenție: tracking-ul a dat 18 ID-uri în OneStop și 5 în ThreePast pentru câțiva oameni (ID-urile se rup). Ignorăm traseele mai scurte de ~1 s și nu numărăm același om de două ori la reintrare.
- `pexels_foodtruck.mp4` nu merge pentru `booth`: picioarele oamenilor ies din cadru, deci punctul de jos al chenarului nu spune unde stau. Rămâne doar pentru slide-uri.

## Coada la toalete, zona interzisă și mulțimea

Se desenează pe 12 dec, în `/admin`, peste cadrul de la iPhone-ul de pe trepied. Zona `crowd` a scenei live are ~10,5 m² (3,5 × 3 m, măsurat cu ruleta). Pentru `shibuya_crossing.webm`, zona `crowd` se desenează pe asfaltul din centru, iar `area_m2` se estimează din dungile trecerii de pietoni. Camera stă sus și în unghi (testul pe coada din lateral a prins doar ~65% din oameni).

## De pregătit pentru Wi-Fi slab

- Pachetul `lap` trebuie instalat dinainte: tracking-ul Ultralytics (ByteTrack) îl cere și încearcă să-l descarce singur la prima rulare.
