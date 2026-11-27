# 4Buildings · sentinella

Controllo esterno della piattaforma 4Buildings: ogni 15 minuti un flusso di GitHub Actions chiama
`https://4buildings-app.vercel.app/api/health` e fallisce se il database non risponde, se l'orologio della
piattaforma è fermo da più di 20 minuti, se la coda degli invii è ferma o se l'ultima copia del database ha più
di 36 ore. Quando fallisce, GitHub manda un'email.

Dice anche se l'AI della piattaforma risponde. Un'AI in pausa (il fornitore non risponde), ferma al tetto del mese o
senza chiave è un avviso nel riepilogo, non un guasto: la piattaforma lavora con le regole e l'amministrazione riceve
già un avviso quando si ferma e uno quando riparte. Per far fallire il giro oltre un certo numero di ore di pausa:
variabile del repository `SENTINELLA_AI_ORE` (per esempio `6`).

Il codice della piattaforma è in un repository privato; qui c'è solo il controllo (`scripts/sentinella.mjs`,
senza dipendenze) e il flusso (`.github/workflows/sentinella.yml`).
