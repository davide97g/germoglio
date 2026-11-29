# Germoglio

Platform 2.5D "fatto a mano" per la serie di dicembre "Videogiochi della mia infanzia", ispirato a LittleBigPlanet.
Germoglio è un personaggio originale: uno spiritello del bosco fatto a maglia (lana salvia e panna, un germoglio con
due foglie di feltro in testa, occhi a bottone, guance di feltro) che attraversa cinque tavoli di bricolage.
Nato dal mock visivo `../craft-mock` (lasciato com'è).

## Avvio

```sh
bun install
bun run dev        # build in dist/ e server su http://localhost:5192
bun run check      # tsc
bun run test       # bot che finisce i 5 livelli + giro di Crea (serve il server su :5192 e Google Chrome)
bun run shots      # screenshot itch (960x720) in itch/out/screenshots e copertina itch/cover.png
```

Parametri URL: `?muto` audio spento, `?tutti` tutti i livelli sbloccati, `?q=low|high` qualità, `#crea=<codice>`
apre un livello condiviso in Crea.

Comandi: A/D o frecce muovi, Spazio salta (variabile), W/S o su/giù cambia piano, tieni Shift o E per afferrare,
Esc/P pausa, M audio. Gamepad (stick/croce, A salta, X/RB/RT afferra, Start pausa) e touch (joystick: scorri su/giù
per cambiare piano, tasti salta e afferra).

## Cosa c'è

- **Germoglio** (`src/germoglio.ts`): proporzioni chibi, maglia procedurale, viso panna ovale con punto festone,
  bottoni o occhi ricamati che sbattono, germoglio su una molla che ondeggia e rimbalza, arti morbidi (tubi deformati
  lungo una bezier ogni frame), squash & stretch, gusci di fibre sulla silhouette, saluto. Costumi: 4 cappelli,
  3 sciarpe, 4 occhi, 5 colori di lana (`src/costumes.ts`).
- **Gioco** (`src/game.ts`): 3 piani, salto variabile con coyote time e buffer, scalino automatico, afferra:
  trascina/spingi/tira le casse, appendersi alle spugne (e spostarsi lungo), corde a pendolo (dondola, sali/scendi),
  leve, pulsanti a pressione (anche con le casse), piattaforme mobili, pistoni, ruote panoramiche, altalene,
  oggetti fisici che cadono e rimbalzano. Pericoli: fuoco di feltro (anche a tempo), stagnola elettrica (a tempo o
  spenta da una leva), schiacciamento, buchi tra i tavoli. Punti di controllo con 4 vite ciascuno.
- **Bolle** con moltiplicatore (prese entro 1,4 s), **premi** che sbloccano costumi e adesivi, tabellone di fine
  livello (bolle, bonus tempo, tempo, premi x/y), record e premi salvati in localStorage.
- **5 livelli** (`src/levels.ts`, temi in `src/decor.ts`): l'orto sul tavolo, la cucina, il bosco in scatola,
  il luna park nella scatola, la soffitta. **Il cassetto** (`src/hub.ts`): scelta del tavolo, armadio, album adesivi,
  opzioni, nick.
- **Crea** (`src/crea.ts`): griglia 0,5 su tre piani, cartone/feltro/legno/spugna, cassa, rocchetto, gomitolo,
  altalena, corda, bolle, partenza, arrivo, controllo, fuoco, adesivi; prova, salva (localStorage), condividi con un
  codice compatto nell'URL (celle RLE + oggetti, base64url).
- **Look** (`src/gfx.ts`, `src/materials.ts`): pmndrs postprocessing con profondità di campo bokeh sul personaggio,
  SMAA, N8AO, tone mapping ACES, vignetta, grana e grade caldo; cartone kraft opaco con onde del cartone ondulato sui
  tagli, lembi piegati, fibre sul feltro (fresnel), lampada calda con decadimento, polvere nei raggi di luce,
  ingombri sfocati in primo piano, cieli dipinti senza ombre blu, fulcro dell'altalena leggibile. Qualità alta/bassa
  (bassa: niente AO, ombre più piccole, DOF più leggero; scelta in automatico sui telefoni).
- **Audio** (`src/audio.ts`): chitarra fingerpicking (Karplus-Strong), carillon, contrabbasso e shaker, un tema per
  livello; effetti sintetizzati. M per il muto.
- **Classifica**: `src/scores.ts` (come i fratelli, `GAME = "germoglio"`), manda la somma dei record.

## Test

- `test/play.ts`: il bot (`test/routes.ts`) gioca ogni livello dall'inizio all'arrivo con input reali sul motore
  fisico (simulazione sincrona a passo fisso) e controlla gli errori in console.
- `test/crea.ts`: dipinge col mouse in Crea, apre il link condiviso in un profilo pulito, verifica che il codice
  torni identico e finisce il livello col bot.
- `test/fuzz.ts` (input a caso su ogni livello), `test/tour.ts`, `test/action.ts`, `test/costumes.ts`,
  `test/devices.ts` (960x720, telefono in orizzontale, 1080p) per gli screenshot.
