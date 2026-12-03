import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { Gfx, type Quality } from "./gfx";
import { Input } from "./input";
import { Audio } from "./audio";
import { Game, type Result } from "./game";
import { LEVELS } from "./levels";
import { THEME_DEFS } from "./decor";
import { Hub } from "./hub";
import { Crea } from "./crea";
import type { LevelDef } from "./level";
import { load, persist, unlocked, addPrize, recordLevel, totalScore, levelsDone } from "./save";
import { PIECES, STICKERS, pieceName, type Slot } from "./costumes";
import { stickerUrl } from "./stickers";
import { player, setNick, submit, board, shownName } from "./scores";
import { manager } from "./materials";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const bar = $("bar").firstElementChild as HTMLElement;
const setLoad = (p: number, msg?: string) => {
  if (!document.getElementById("loading")) return;
  bar.style.width = `${Math.round(p * 100)}%`;
  if (msg) $("load-msg").textContent = msg;
};

setLoad(0.05);
await RAPIER.init();
setLoad(0.3, "sto ritagliando il cartone…");

const save = load();
const touchy = matchMedia("(pointer: coarse)").matches;
const quality: Quality = (params.get("q") as Quality) || save.quality || (touchy ? "low" : "high");
const gfx = new Gfx(quality);
const input = new Input();
input.mountTouch(document.body);
const audio = new Audio();
const hub = new Hub();
const crea = new Crea(gfx, input);

// ---------- theme ----------
function applyTheme(id: string) {
  const th = THEME_DEFS[id] ?? THEME_DEFS.orto;
  gfx.scene.background = new THREE.Color(th.bg);
  gfx.key.color.set(th.key[0]);
  gfx.key.intensity = th.key[1];
  gfx.hemi.color.set(th.hemi[0]);
  gfx.hemi.groundColor.set(th.hemi[1]);
  gfx.hemi.intensity = th.hemi[2];
  gfx.rim.color.set(th.rim[0]);
  gfx.rim.intensity = th.rim[1];
  gfx.lamp.color.set(th.lamp[0]);
  gfx.lamp.intensity = th.lamp[1];
  gfx.scene.environmentIntensity = th.env;
  (gfx.grade.uniforms.get("warm") as THREE.Uniform).value = th.warm;
  return th;
}

// ---------- state ----------
type Mode = "loading" | "hub" | "play" | "crea";
let mode: Mode = "loading";
let game: Game | null = null;
let decorGroup: THREE.Group | null = null;
let decorTick: ((t: number) => void) | null = null;
let current: { def: LevelDef; index: number; test: boolean } | null = null;
let paused = false;
let resultsShown = false;
const focus = gfx.focus;

const panels = ["levels", "wardrobe", "stickers", "options", "pause", "results", "over", "share"];
function show(id: string | null) {
  for (const p of panels) $(p).classList.toggle("hidden", p !== id);
}

function toast(msg: string, ms = 2200) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  t.style.opacity = "1";
  clearTimeout((toast as unknown as { h: number }).h);
  (toast as unknown as { h: number }).h = window.setTimeout(() => {
    t.style.opacity = "0";
    setTimeout(() => t.classList.add("hidden"), 300);
  }, ms);
}

function pop(text: string, at: THREE.Vector3) {
  const v = at.clone().project(gfx.camera);
  const el = document.createElement("div");
  el.className = "pop";
  el.textContent = text;
  el.style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`;
  el.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight - 30}px`;
  $("pops").appendChild(el);
  setTimeout(() => el.remove(), 900);
}

function setLives(n: number, max: number) {
  $("lives").innerHTML = "<b>" + "♥".repeat(n) + "</b><s>" + "♥".repeat(Math.max(0, max - n)) + "</s>";
}

// ---------- levels ----------
function clearLevel() {
  if (game) {
    gfx.scene.remove(game.level.group);
    game.dispose();
    game = null;
  }
  if (decorGroup) {
    gfx.scene.remove(decorGroup);
    decorGroup.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    decorGroup = null;
  }
}

function startLevel(def: LevelDef, index: number, test = false) {
  clearLevel();
  gfx.scene.remove(hub.group);
  crea.hide();
  const th = applyTheme(def.theme);
  decorGroup = new THREE.Group();
  decorTick = th.build(def, decorGroup);
  gfx.scene.add(decorGroup);
  current = { def, index, test };
  resultsShown = false;
  game = new Game(def, th.tints, load().outfit, gfx.quality === "high", input, {
    score: (s, add, mult, at) => {
      $("score").textContent = String(s);
      pop(mult > 1 ? `+${add} x${mult}` : `+${add}`, at);
    },
    lives: setLives,
    prize: (id) => {
      if (!test) addPrize(id);
      toast(`Premio: ${pieceName(id)}!`);
      updatePrizes();
    },
    checkpoint: () => toast("Punto di controllo", 1200),
    finish: (r) => {
      $("combo").classList.remove("on");
      $("score").textContent = String(r.score);
      setTimeout(() => showResults(r), 1600);
    },
    gameover: () => {
      show("over");
    },
    sfx: (n, o) => audio.sfx(n, o),
    combo: (m) => {
      const c = $("combo");
      c.textContent = `x${m}`;
      c.classList.toggle("on", m > 1);
    },
  }, def.par ?? 90);
  gfx.scene.add(game.level.group);
  mode = "play";
  paused = false;
  document.body.classList.add("playing");
  $("menu").classList.add("hidden");
  $("hud").classList.remove("hidden");
  $("score").textContent = "0";
  setLives(game.lives, game.maxLives);
  updatePrizes();
  $("combo").classList.remove("on");
  show(null);
  const help = $("help");
  help.classList.remove("hidden");
  help.style.opacity = "0.9";
  setTimeout(() => (help.style.opacity = "0"), 9000);
  audio.startMusic(def.theme);
  acc = 0;
  toast(def.name, 2000);
}
function updatePrizes() {
  if (!game) return;
  $("prizes").textContent = `premi ${game.prizes.length}/${game.level.prizeIds.length}`;
  $("prizes").classList.toggle("hidden", game.level.prizeIds.length === 0);
}

async function showResults(r: Result) {
  if (!current || resultsShown) return;
  resultsShown = true;
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  $("r-title").textContent = current.test ? "Prova finita!" : `${current.def.name}: finito!`;
  $("r-bub").textContent = `${r.bubbles} (${r.bubblesGot}/${r.bubbleTotal})`;
  $("r-tb").textContent = String(r.timeBonus);
  $("r-time").textContent = fmt(r.time);
  $("r-prz").textContent = `${r.prizes.length}/${r.prizeTotal}`;
  $("r-score").textContent = String(r.score);
  $("r-new").innerHTML = r.prizes.map((p) => `<span>${pieceName(p)}</span>`).join("");
  $("r-next").classList.toggle("hidden", current.test || current.index >= LEVELS.length - 1);
  $("r-hub").textContent = current.test ? "Torna a Crea" : "Al cassetto";
  $("board").innerHTML = "";
  show("results");
  if (current.test) return;
  const better = recordLevel(current.def.id, r.score, r.time);
  if (better) $("r-title").textContent += " Record!";
  const rank = await submit(totalScore(), levelsDone(), 0);
  const b = await board(5);
  if (b && b.rows.length) {
    $("board").innerHTML =
      `<div><span>Classifica (somma dei record)</span><span></span></div>` +
      b.rows.map((row) => `<div class="${row.me ? "me" : ""}"><span>${row.rank}. ${row.me ? "TU" : escH(shownName(row))}</span><span>${row.score}</span></div>`).join("") +
      (b.me && rank && rank > 5 ? `<div class="me"><span>${rank}. TU</span><span>${b.me.score}</span></div>` : "");
  }
}

const escH = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- hub ----------
function toHub() {
  clearLevel();
  crea.hide();
  mode = "hub";
  paused = false;
  document.body.classList.remove("playing");
  applyTheme("orto");
  gfx.scene.background = new THREE.Color(0x2a2018);
  gfx.lamp.intensity = 25;
  hub.setOutfit(load().outfit, gfx.quality === "high");
  hub.setStickers(STICKERS.filter((s) => unlocked(s.id)).map((s) => s.id));
  hub.view = "menu";
  gfx.scene.add(hub.group);
  $("hud").classList.add("hidden");
  $("help").classList.add("hidden");
  $("crea-ui").classList.add("hidden");
  $("menu").classList.remove("hidden");
  $("m-total").textContent = `record totale: ${totalScore()} · tavoli finiti: ${levelsDone()}/${LEVELS.length}`;
  show(null);
  audio.startMusic("hub");
}

function levelList() {
  const s = load();
  const all = params.has("tutti");
  $("level-list").innerHTML = LEVELS.map((L, i) => {
    const rec = s.levels[L.id];
    const open = all || i === 0 || !!s.levels[LEVELS[i - 1].id]?.done;
    const prizes = L.ents.filter((e) => e.k === "prize").map((e) => (e as { id: string }).id);
    const got = prizes.filter((p) => s.prizes.includes(p)).length;
    return `<button class="card ${open ? "" : "locked"}" data-lv="${i}" ${open ? "" : "disabled"}>
      <span class="num">${i + 1}</span>
      <span><span class="nm">${L.name}</span><br><span class="meta">${open ? (rec ? `record ${rec.best} · premi ${got}/${prizes.length}` : `premi ${got}/${prizes.length}`) : "finisci il tavolo prima"}</span></span>
      <span class="meta">${rec?.done ? "✓" : ""}</span></button>`;
  }).join("");
  for (const b of $("level-list").querySelectorAll<HTMLButtonElement>("[data-lv]"))
    b.onclick = () => {
      audio.sfx("ui");
      const i = +b.dataset.lv!;
      startLevel(LEVELS[i], i);
    };
}

function wardrobe() {
  const s = load();
  const slots: [Slot, string][] = [
    ["hat", "Cappello"],
    ["scarf", "Sciarpa"],
    ["eyes", "Occhi"],
    ["color", "Lana"],
  ];
  $("ward-slots").innerHTML = slots
    .map(
      ([slot, name]) =>
        `<div class="slot"><h3>${name}</h3><div class="row">${PIECES.filter((p) => p.slot === slot)
          .map((p) => {
            const u = unlocked(p.id);
            return `<button class="chip ${s.outfit[slot] === p.id ? "on" : ""} ${u ? "" : "locked"}" data-p="${p.id}" data-s="${slot}" title="${u ? p.name : "si trova in una bolla premio"}">${u ? p.name : "?"}</button>`;
          })
          .join("")}</div></div>`,
    )
    .join("");
  for (const b of $("ward-slots").querySelectorAll<HTMLButtonElement>("[data-p]"))
    b.onclick = () => {
      const id = b.dataset.p!;
      if (!unlocked(id)) {
        audio.sfx("nope");
        toast("Si trova in una bolla premio");
        return;
      }
      audio.sfx("ui");
      s.outfit[b.dataset.s as Slot] = id;
      persist();
      hub.setOutfit(s.outfit, gfx.quality === "high");
      hub.doll?.wave();
      wardrobe();
    };
}

function stickerBook() {
  $("st-grid").innerHTML = STICKERS.map((st) => {
    const u = unlocked(st.id);
    return `<div class="st ${u ? "" : "locked"}"><img src="${stickerUrl(st.id)}" alt="${st.name}"><span>${u ? st.name : "?"}</span></div>`;
  }).join("");
}

function optionsUi() {
  for (const b of $("opt-q").querySelectorAll<HTMLButtonElement>("button")) b.classList.toggle("on", b.dataset.q === gfx.quality);
  for (const b of $("opt-a").querySelectorAll<HTMLButtonElement>("button")) b.classList.toggle("on", (b.dataset.a === "off") === audio.muted);
  $("p-quality").textContent = `Qualità: ${gfx.quality === "high" ? "alta" : "bassa"}`;
}
function setQuality(q: Quality) {
  gfx.setQuality(q);
  save.quality = q;
  persist();
  if (mode === "hub") hub.setOutfit(load().outfit, q === "high");
  optionsUi();
}

// ---------- wiring ----------
const click = (id: string, f: () => void) =>
  ($(id).onclick = () => {
    audio.unlock();
    audio.sfx("ui");
    f();
  });
click("m-play", () => {
  $("menu").classList.add("hidden");
  levelList();
  show("levels");
});
click("m-wardrobe", () => {
  wardrobe();
  hub.view = "wardrobe";
  $("menu").classList.add("hidden");
  show("wardrobe");
});
click("m-stickers", () => {
  $("menu").classList.add("hidden");
  stickerBook();
  show("stickers");
});
click("m-options", () => {
  $("menu").classList.add("hidden");
  optionsUi();
  show("options");
});
click("m-crea", () => enterCrea());
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-back]"))
  b.onclick = () => {
    audio.sfx("ui");
    if (mode === "crea") {
      show(null);
      return;
    }
    hub.view = "menu";
    $("menu").classList.remove("hidden");
    show(null);
  };
for (const b of $("opt-q").querySelectorAll<HTMLButtonElement>("button")) b.onclick = () => setQuality(b.dataset.q as Quality);
for (const b of $("opt-a").querySelectorAll<HTMLButtonElement>("button"))
  b.onclick = () => {
    audio.unlock();
    if ((b.dataset.a === "off") !== audio.muted) audio.toggleMute();
    optionsUi();
  };
click("p-resume", () => setPause(false));
click("p-retry", () => current && startLevel(current.def, current.index, current.test));
click("p-quality", () => setQuality(gfx.quality === "high" ? "low" : "high"));
click("p-quit", () => (current?.test ? backToCrea() : toHub()));
click("r-next", () => current && startLevel(LEVELS[current.index + 1], current.index + 1));
click("r-retry", () => current && startLevel(current.def, current.index, current.test));
click("r-hub", () => (current?.test ? backToCrea() : toHub()));
click("o-retry", () => current && startLevel(current.def, current.index, current.test));
click("o-hub", () => (current?.test ? backToCrea() : toHub()));

const nickIn = $<HTMLInputElement>("nick-in");
nickIn.value = player().nick || "";
$("nick").addEventListener("submit", (e) => {
  e.preventDefault();
  setNick(nickIn.value);
  nickIn.blur();
  toast(nickIn.value ? `Ciao ${nickIn.value}!` : "Nick tolto");
});
nickIn.addEventListener("change", () => setNick(nickIn.value));

function setPause(on: boolean) {
  if (mode !== "play" || !game || game.state === "finished") return;
  paused = on;
  if (on) {
    optionsUi();
    show("pause");
  } else show(null);
}

// hub: drag to spin Germoglio
gfx.renderer.domElement.addEventListener("pointerdown", (e) => {
  audio.unlock();
  if (mode !== "hub") return;
  hub.dragging = true;
  let lx = e.clientX;
  const mv = (ev: PointerEvent) => {
    hub.spin((ev.clientX - lx) * 0.01);
    lx = ev.clientX;
  };
  const up = () => {
    hub.dragging = false;
    removeEventListener("pointermove", mv);
    removeEventListener("pointerup", up);
  };
  addEventListener("pointermove", mv);
  addEventListener("pointerup", up);
});
addEventListener("keydown", () => audio.unlock(), { once: true });

// ---------- crea ----------
function enterCrea(code?: string) {
  clearLevel();
  gfx.scene.remove(hub.group);
  mode = "crea";
  document.body.classList.remove("playing");
  $("menu").classList.add("hidden");
  $("hud").classList.add("hidden");
  $("help").classList.add("hidden");
  show(null);
  const th = applyTheme("crea");
  void th;
  crea.show(code);
  audio.startMusic("crea");
}
function backToCrea() {
  clearLevel();
  enterCrea();
}
crea.onTest = (def) => startLevel(def, -1, true);
crea.onExit = () => toHub();
crea.onToast = (m) => toast(m);
crea.onShare = (url) => {
  $<HTMLTextAreaElement>("share-box").value = url;
  show("share");
};
click("s-copy", () => {
  const box = $<HTMLTextAreaElement>("share-box");
  box.select();
  navigator.clipboard?.writeText(box.value).then(
    () => toast("Link copiato"),
    () => document.execCommand("copy"),
  );
});

// ---------- loop ----------
const clock = new THREE.Clock();
let acc = 0;
let time = 0;
const FIX = 1 / 60;

function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;
  input.pollPad();
  if (input.ui("mute")) {
    audio.unlock();
    toast(audio.toggleMute() ? "Audio spento" : "Audio acceso", 1000);
  }
  if (mode === "play" && game) {
    if (input.ui("pause")) setPause(!paused);
    if (!paused && !(window as unknown as { freeze?: boolean }).freeze) {
      acc += dt;
      while (acc >= FIX) {
        game.step(FIX);
        acc -= FIX;
      }
      const s = Math.floor(game.time);
      $("timer").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    } else input.consume();
    game.frame(paused ? 0 : dt, time, gfx.camera, focus);
    decorTick?.(time);
    gfx.follow(game.pos);
    gfx.lamp.position.set(gfx.camera.position.x + 3.5, 7.5, 3.5);
    gfx.lamp.target.position.copy(game.pos);
  } else if (mode === "hub") {
    hub.update(dt, time, gfx.camera, focus);
    gfx.follow(new THREE.Vector3(1, 0, 0));
    gfx.lamp.position.set(4, 6, 4);
    gfx.lamp.target.position.set(1.2, 0, -0.5);
    if (input.ui("pause") && hub.view === "wardrobe") {
      hub.view = "menu";
      $("menu").classList.remove("hidden");
      show(null);
    }
    input.consume();
  } else if (mode === "crea") {
    crea.update(dt, time, gfx.camera, focus);
    gfx.follow(crea.center());
    gfx.lamp.position.set(gfx.camera.position.x + 3, 7, 4);
    gfx.lamp.target.position.copy(crea.center());
    input.consume();
  }
  input.clearUi();
  gfx.render(dt);
  requestAnimationFrame(frame);
}

// ---------- boot: wait for textures, warm up shaders ----------
manager.onProgress = (_u, done, total) => setLoad(0.3 + 0.55 * (done / Math.max(1, total)), "sto ritagliando il cartone…");
const texturesReady = new Promise<void>((res) => {
  manager.onLoad = () => res();
  setTimeout(res, 15000);
});
toHub();
await texturesReady;
setLoad(0.9, "sto cucendo i bottoni…");
gfx.renderer.compile(gfx.scene, gfx.camera);
setLoad(1);
mode = "hub";
requestAnimationFrame(frame);
setTimeout(() => {
  $("loading").style.opacity = "0";
  setTimeout(() => $("loading").remove(), 700);
}, 150);
(window as unknown as { ready: boolean }).ready = true;

const shared = location.hash.match(/#crea=([\w-]+)/);
if (shared) enterCrea(shared[1]);

// ---------- debug hooks (screenshots, scripted bot) ----------
(window as unknown as Record<string, unknown>).G = {
  gfx,
  input,
  audio,
  LEVELS,
  get game() {
    return game;
  },
  get mode() {
    return mode;
  },
  crea,
  start: (i: number) => startLevel(LEVELS[i], i),
  hub: toHub,
  enterCrea,
  shot: (on = true) => document.body.classList.toggle("shot", on),
  /** hold actions in real time (screenshots of the doll in motion) */
  outfit: (o: Record<string, string>) => {
    Object.assign(load().outfit, o);
    hub.setOutfit(load().outfit, gfx.quality === "high");
    hub.view = "wardrobe";
    $("menu").classList.add("hidden");
  },
  still: (on = true) => (hub.still = on),
  hold: (a: string[] | null) => (input.bot = a ? (new Set(a) as Set<never>) : null),
  press: (a: string) => input.press(a as never),
  /** Run the current level synchronously with a scripted input route; returns where it ended. */
  sim(route: { hold?: string[]; press?: string[]; frames?: number; until?: string; max?: number; log?: boolean }[], maxFrames = 60 * 300) {
    if (!game) return null;
    const g = game;
    const bot = new Set<string>();
    input.bot = bot as Set<never>;
    let frames = 0;
    const log: string[] = [];
    try {
      for (const st of route) {
        bot.clear();
        for (const h of st.hold ?? []) bot.add(h);
        for (const p of st.press ?? []) input.press(p as never);
        const cond = st.until ? (new Function("g", "p", `return (${st.until});`) as (g: Game, p: THREE.Vector3) => boolean) : null;
        const limit = st.frames ?? st.max ?? 600;
        let n = 0;
        while (n < limit && frames < maxFrames) {
          if (cond && cond(g, g.pos)) break;
          g.step(FIX);
          n++;
          frames++;
          if (g.state === "finished") break;
        }
        if ((st as { log?: boolean }).log) log.push(`@${route.indexOf(st)} x=${g.pos.x.toFixed(2)} y=${g.pos.y.toFixed(2)} L${g.layer} ${g.grab?.k ?? "-"} ${g.state}`);
        if (cond && !cond(g, g.pos) && g.state !== "finished") log.push(`timeout: ${st.until} at x=${g.pos.x.toFixed(2)} y=${g.pos.y.toFixed(2)} layer=${g.layer} state=${g.state}`);
        if (g.state === "finished") break;
      }
    } finally {
      input.bot = null;
    }
    const p = g.pos;
    return { state: g.state, frames, time: +g.time.toFixed(1), x: +p.x.toFixed(2), y: +p.y.toFixed(2), layer: g.layer, deaths: g.deaths, score: g.score, prizes: g.prizes, bubbles: g.bubblesGot, log };
  },
};
