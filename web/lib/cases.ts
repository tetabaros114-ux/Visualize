/* Cazurile de utilizare (/cazuri): citite din evaluările engine-ului, la randare pe server (în build,
   pentru site-ul static de pe Netlify). Doar pe server: folosește fișierele de pe disc.
   - data/evals/index.json:       { generated_at, cases: [{ id, file, case, camera_id, passed, title, video }] }
   - data/evals/<scenariu>.json:   { id, case, camera_id, passed, title, summary, outputs, accuracy,
                                     features, note, video, ... }   (formatul: design/flo_v3/DATE_ENGINE.md, „Cazuri”)
   - web/public/cazuri/<id>.mp4:   video-ul adnotat (nu e în git; dacă lipsește, cardul spune „Video în pregătire”).
   Nicio cifră nu se scrie aici: dacă un fișier lipsește sau nu se poate citi, cazul n-are cifre.
   Calea e relativă la folderul site-ului (web/ sau copia de build .replay-build/, ambele lângă data/). */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** `value`: o cifră sau un text scurt (de exemplu direcția valului: „față-dreapta”). */
export type CaseOutput = { label: string; value: number | string; unit?: string; at_least?: boolean };
export type CaseAccuracy = { label: string; engine?: number; truth?: number; value?: number };
export type CaseFeature = { id: string; label: string; active: boolean };
/** O parte a video-ului (cazul 8 are două: coada reală, apoi intersecția), din `video_info.parts`. */
export type CasePart = { what: string; from: number; to: number };
/** Creditul unui clip care nu e al nostru (`clip.credit` sau `clip.<parte>.credit`); `what` = partea din video. */
export type CaseCredit = { what: string | null; text: string };

export type CaseEval = {
  id: string;
  case: number;
  camera_id: string | null;
  passed: boolean;
  title: string | null;
  summary: string | null;
  outputs: CaseOutput[];
  accuracy: CaseAccuracy[];
  features: CaseFeature[];
  note: string | null;
  /** adresa video-ului pe site, doar dacă fișierul există în public/ */
  video: string | null;
  poster: string | null;
  parts: CasePart[];
  credits: CaseCredit[];
};

export type CasesData = { generatedAt: number | null; cases: CaseEval[] };

const ROOT = process.cwd();
const EVALS = join(ROOT, "..", "data", "evals");
const PUBLIC = join(ROOT, "public");

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const list = (v: unknown) => (Array.isArray(v) ? v : []);

/** Fișierul din public/ pentru o adresă de site („/cazuri/x.mp4”), dacă există. */
function publicUrl(url: string | null): string | null {
  if (!url || !url.startsWith("/") || url.includes("..")) return null;
  return existsSync(join(PUBLIC, url)) ? url : null;
}

function parseCase(entry: Obj): CaseEval | null {
  const id = str(entry.id);
  if (!id || !/^[\w-]+$/.test(id)) return null;
  const file = str(entry.file) ?? `${id}.json`;
  const detail = obj(readJson(join(EVALS, file.replace(/[^\w.-]/g, "")))) ?? {};
  const pick = (k: string) => (k in detail ? detail[k] : entry[k]);
  const n = pick("case");
  const outputs = list(detail.outputs)
    .map(obj)
    // value null (engine-ul n-a avut ce măsura) = cifra nu apare
    .filter((o): o is Obj => !!o && !!str(o.label) && (isNum(o.value) || !!str(o.value)))
    .map((o) => ({ label: str(o.label)!, value: isNum(o.value) ? o.value : str(o.value)!, unit: str(o.unit) ?? undefined, at_least: o.at_least === true }));
  const accuracy = list(detail.accuracy)
    .map(obj)
    .filter((o): o is Obj => !!o && !!str(o.label) && ((isNum(o.engine) && isNum(o.truth)) || isNum(o.value)))
    .map((o) => ({ label: str(o.label)!, engine: isNum(o.engine) ? o.engine : undefined, truth: isNum(o.truth) ? o.truth : undefined, value: isNum(o.value) ? o.value : undefined }));
  const features = list(detail.features)
    .map(obj)
    .filter((o): o is Obj => !!o && !!str(o.label))
    .map((o) => ({ id: str(o.id) ?? str(o.label)!, label: str(o.label)!, active: o.active === true }));
  const parts = list(obj(detail.video_info)?.parts)
    .map(obj)
    .filter((o): o is Obj => !!o && !!str(o.what) && isNum(o.from_s) && isNum(o.to_s))
    .map((o) => ({ what: str(o.what)!, from: o.from_s as number, to: o.to_s as number }));
  // creditele clipurilor luate de la alții (licența cere să rămână vizibile lângă video); o parte a
  // clipului (clip.queue, clip.crowd) ține de partea cu același loc din video_info.parts
  const clip = obj(detail.clip) ?? {};
  const credits: CaseCredit[] = [];
  if (str(clip.credit)) credits.push({ what: null, text: str(clip.credit)! });
  Object.values(clip).forEach((sub, i) => {
    const text = str(obj(sub)?.credit);
    if (text) credits.push({ what: parts.length === Object.keys(clip).length ? parts[i].what : null, text });
  });
  const v = pick("video"); // null = fără video, intenționat (de exemplu oameni reali neblurați)
  const video = v === null ? null : publicUrl(str(v) ?? `/cazuri/${id}.mp4`);
  return {
    id,
    case: isNum(n) ? n : 0,
    camera_id: str(pick("camera_id")),
    passed: pick("passed") === true,
    title: str(pick("title")),
    summary: str(detail.summary),
    outputs,
    accuracy,
    features,
    note: str(detail.note),
    video,
    poster: video ? publicUrl(video.replace(/\.mp4$/, ".jpg")) : null,
    parts,
    credits,
  };
}

/** Toate cazurile din evaluări, în ordinea din index.json. Fără index: listă goală. */
export function readCases(): CasesData {
  const index = obj(readJson(join(EVALS, "index.json")));
  if (!index) return { generatedAt: null, cases: [] };
  const cases = list(index.cases)
    .map(obj)
    .filter((e): e is Obj => !!e)
    .map(parseCase)
    .filter((c): c is CaseEval => !!c);
  return { generatedAt: isNum(index.generated_at) ? index.generated_at : null, cases };
}
