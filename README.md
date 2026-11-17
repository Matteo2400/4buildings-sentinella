# 4Buildings · sentinella

Controllo esterno della piattaforma 4Buildings: ogni 15 minuti un flusso di GitHub Actions chiama
`https://4buildings-app.vercel.app/api/health` e fallisce se il database non risponde, se l'orologio della
piattaforma è fermo da più di 20 minuti, se la coda degli invii è ferma o se l'ultima copia del database ha più
di 36 ore. Quando fallisce, GitHub manda un'email.

Il codice della piattaforma è in un repository privato; qui c'è solo il controllo (`scripts/sentinella.mjs`,
senza dipendenze) e il flusso (`.github/workflows/sentinella.yml`).
