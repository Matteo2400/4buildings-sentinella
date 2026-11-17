// Sentinella esterna (.github/workflows/sentinella.yml): chiama /api/health della piattaforma e fallisce se
// - il database non risponde o la risposta non è quella attesa;
// - l'ultimo giro dell'orologio ha più di 20 minuti (gira ogni 5);
// - la coda degli invii è ferma (invii in scadenza da più di 15 minuti);
// - l'ultima copia del database ha più di 36 ore.
// Se nessuna copia è mai arrivata (flusso delle copie non ancora configurato) è solo un avviso.
// Uso: node scripts/sentinella.mjs [indirizzo]   (predefinito: SENTINELLA_URL o la produzione)
// Nessuna dipendenza: gira con il solo Node, senza npm ci. Si prova nei test unitari (valuta).
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const CLOCK_MAX_S = 20 * 60;
export const BACKUP_MAX_H = 36;
export const DEFAULT_URL = "https://4buildings-app.vercel.app";

/**
 * Giudizio sulla risposta di /api/health.
 * @param {number} status codice HTTP (0 se la richiesta non è arrivata)
 * @param {any} body corpo JSON (null se non è JSON)
 * @param {string | null} [networkError]
 * @returns {{ ok: boolean, failures: string[], warnings: string[], lines: string[] }}
 */
export function valuta(status, body, networkError = null) {
  const failures = [];
  const warnings = [];
  const lines = [];
  if (networkError) {
    failures.push(`La piattaforma non risponde: ${networkError}`);
    return { ok: false, failures, warnings, lines };
  }
  if (!body || typeof body !== "object") {
    failures.push(`Risposta non valida da /api/health (HTTP ${status}): non è lo stato della piattaforma.`);
    return { ok: false, failures, warnings, lines };
  }
  if (status !== 200 && status !== 503) failures.push(`/api/health ha risposto HTTP ${status}.`);
  if (body.database !== "ok") failures.push("Il database non risponde.");
  else lines.push(`Database: ok${typeof body.databaseMs === "number" ? ` (${body.databaseMs} ms)` : ""}`);

  const age = body.orologio?.etaSecondi;
  if (body.database === "ok") {
    if (typeof age !== "number") failures.push("L'orologio non ha mai completato un giro.");
    else if (age > CLOCK_MAX_S) failures.push(`L'orologio è fermo: ultimo giro ${Math.round(age / 60)} minuti fa (soglia ${CLOCK_MAX_S / 60}).`);
    else lines.push(`Orologio: ultimo giro ${Math.round(age / 60)} minuti fa`);

    const q = body.invii;
    if (!q) warnings.push("La risposta non dice lo stato della coda degli invii (versione vecchia della piattaforma?).");
    else if (q.ferma) failures.push(`La coda degli invii è ferma: ${q.inRitardo} ${q.inRitardo === 1 ? "invio" : "invii"} in ritardo di oltre 15 minuti.`);
    else lines.push(`Coda degli invii: ${q.inCoda} in coda, nessuno in ritardo`);

    const c = body.copie;
    if (!c) warnings.push("La risposta non dice l'età delle copie (versione vecchia della piattaforma?).");
    else if (!c.ultimaCopia) warnings.push("Nessuna copia del database è mai arrivata: il flusso «Copie del database» non è ancora configurato.");
    else if (typeof c.etaOre === "number" && c.etaOre > BACKUP_MAX_H) failures.push(`L'ultima copia del database ha ${Math.round(c.etaOre)} ore (soglia ${BACKUP_MAX_H}).`);
    else lines.push(`Ultima copia del database: ${c.etaOre} ore fa${c.ultimaProvaRipristino ? `, ultima prova di ripristino ${c.ultimaProvaRipristino.esito}` : ""}`);
    if (c?.ultimaProvaRipristino?.esito === "fallita") failures.push("L'ultima prova di ripristino della copia è fallita.");
  }
  if (body.versione) lines.push(`Versione pubblicata: ${body.versione}`);
  return { ok: failures.length === 0, failures, warnings, lines };
}

async function ask(url) {
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/api/health`, { headers: { "User-Agent": "4Buildings-sentinella", Accept: "application/json" }, signal: AbortSignal.timeout(20_000), redirect: "follow" });
    const text = await res.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    return { status: res.status, body, error: null };
  } catch (e) {
    return { status: 0, body: null, error: e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e) };
  }
}

async function main() {
  const url = (process.argv[2] || process.env.SENTINELLA_URL || DEFAULT_URL).trim();
  let r = await ask(url);
  let v = valuta(r.status, r.body, r.error);
  // un intoppo di rete o un 5xx isolato non deve far partire un'email: si riprova una volta dopo 30 secondi
  if (!v.ok) {
    await new Promise((ok) => setTimeout(ok, Number(process.env.SENTINELLA_ATTESA_MS ?? 30_000)));
    r = await ask(url);
    v = valuta(r.status, r.body, r.error);
  }
  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  })();
  const report = [
    `### Sentinella · ${host}: ${v.ok ? "tutto a posto" : "GUASTO"}`,
    "",
    ...v.failures.map((f) => `- **${f}**`),
    ...v.warnings.map((w) => `- Avviso: ${w}`),
    ...v.lines.map((l) => `- ${l}`),
  ].join("\n");
  console.log(report);
  for (const w of v.warnings) console.log(`::warning::${w}`);
  for (const f of v.failures) console.log(`::error::${f}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  process.exit(v.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.log(`::error::La sentinella non è riuscita a controllare: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  });
}
