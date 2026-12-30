/* ---------- Idioma ---------- */
const PT = {
  docTitle: document.title,
  docDescription: document.querySelector("meta[name=description]").content,
  cvClients: "clientes",
  cvPool: "pool: 50",
  cvDb: "PostgreSQL: máx. 100",
};
const texts = document.querySelectorAll("[data-i18n]");
const alts = document.querySelectorAll("[data-i18n-alt]");
const files = document.querySelectorAll("[data-i18n-href]");
const labels = document.querySelectorAll("[data-i18n-label]");
texts.forEach((el) => { PT[el.dataset.i18n] = el.textContent; });
labels.forEach((el) => { PT[el.dataset.i18nLabel] = el.getAttribute("aria-label"); });
alts.forEach((el) => { PT[el.dataset.i18nAlt] = el.alt; });
files.forEach((el) => { PT[el.dataset.i18nHref] = el.getAttribute("href"); });

let dict = PT;

function setLang(lang) {
  dict = lang === "en" ? EN : PT;
  document.documentElement.lang = lang === "en" ? "en" : "pt-BR";
  document.title = dict.docTitle;
  document.querySelector("meta[name=description]").content = dict.docDescription;
  texts.forEach((el) => { el.textContent = dict[el.dataset.i18n]; });
  labels.forEach((el) => { el.setAttribute("aria-label", dict[el.dataset.i18nLabel]); });
  files.forEach((el) => { el.setAttribute("href", dict[el.dataset.i18nHref]); });
  alts.forEach((el) => { el.alt = dict[el.dataset.i18nAlt]; });
  document.querySelectorAll("[data-lang]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  });
}

function initialLang() {
  const asked = new URLSearchParams(location.search).get("lang");
  if (asked === "pt" || asked === "en") return asked;
  try {
    const saved = localStorage.getItem("lang");
    if (saved === "pt" || saved === "en") return saved;
  } catch { /* armazenamento bloqueado: segue para o idioma do navegador */ }
  return navigator.language.toLowerCase().startsWith("pt") ? "pt" : "en";
}

setLang(initialLang());

document.querySelectorAll("[data-lang]").forEach((b) => {
  b.addEventListener("click", () => {
    const lang = b.dataset.lang;
    setLang(lang);
    try { localStorage.setItem("lang", lang); } catch { /* sem armazenamento */ }
    const url = new URL(location.href);
    url.searchParams.set("lang", lang);
    try { history.replaceState(null, "", url); } catch { /* aberto como arquivo local */ }
    draw();
  });
});

/* ---------- Tabuleiro do Sudoku ---------- */
const hidden = "110101011101010110011101101101011010110110011010110101101101110011010101110101011";
document.getElementById("sudoku").innerHTML = Array.from({ length: 81 }, (_, i) => {
  const r = Math.floor(i / 9);
  const n = ((r * 3 + Math.floor(r / 3) + (i % 9)) % 9) + 1;
  const pick = i === 40;
  return `<span${pick ? ' class="pick"' : ""}>${pick || hidden[i] === "0" ? n : ""}</span>`;
}).join("");

/* ---------- Simulação de conexões ---------- */
const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

const DB_MAX = 100;        // max_connections
const POOL_SIZE = 50;
const SERVICE = 0.8;       // segundos que cada conexão fica ocupada
const CALM = 22;           // requisições por segundo
const SPIKE = 180;
const SPIKE_TIME = 1.5;
const AUTO_EVERY = 10;     // pico automático, em segundos

let mode = "direct";
let W = 0, H = 0;
let sim;

function reset() {
  sim = { t: 0, next: 0, spikeUntil: 0, lastSpike: -AUTO_EVERY + 1.5, moving: [], queue: 0, falling: [], slots: Array(DB_MAX).fill(0), refused: 0 };
}

function spike() {
  sim.spikeUntil = sim.t + SPIKE_TIME;
  sim.lastSpike = sim.t;
  sim.refused = 0;
}

function freeSlot() {
  const limit = mode === "pool" ? POOL_SIZE : DB_MAX;
  for (let i = 0; i < limit; i++) if (sim.slots[i] <= 0) return i;
  return -1;
}

function occupy(i) { sim.slots[i] = SERVICE * (0.75 + Math.random() * 0.5); }

function step(dt) {
  sim.t += dt;
  if (sim.t - sim.lastSpike > AUTO_EVERY) spike();

  sim.next += dt * (sim.t < sim.spikeUntil ? SPIKE : CALM);
  while (sim.next >= 1) {
    sim.next -= 1;
    sim.moving.push({ p: 0, y: Math.random(), v: 1.5 + Math.random() * 0.7 });
  }

  for (let i = 0; i < DB_MAX; i++) if (sim.slots[i] > 0) sim.slots[i] -= dt;

  while (sim.queue > 0) {
    const i = freeSlot();
    if (i < 0) break;
    occupy(i);
    sim.queue--;
  }

  sim.moving = sim.moving.filter((m) => {
    m.p += m.v * dt;
    if (m.p < 1) return true;
    const i = freeSlot();
    if (i >= 0) occupy(i);
    else if (mode === "pool") sim.queue++;
    else {
      sim.refused++;
      sim.falling.push({ y: m.y, life: 0, vx: 0.4 + Math.random() * 0.6 });
    }
    return false;
  });
  sim.falling = sim.falling.filter((f) => (f.life += dt * 1.3) < 1);
}

function layout() {
  const c = Math.min(Math.max(11, W / 46), (H - 40) / 11, 24);
  const top = 30 + (H - 34 - c * 10) / 2;
  const dbX = W - c * 10 - 2;
  const poolX = dbX - c * 5 - Math.max(18, W * 0.1);
  return { c, top, dbX, poolX, gate: mode === "pool" ? poolX : dbX };
}

function cell(x, y, c, on, color) {
  ctx.fillStyle = on ? color : "#145060";
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, c - 2.5, c - 2.5, Math.min(3, c / 5));
  ctx.fill();
}

function draw() {
  if (!W) return;
  const { c, top, dbX, poolX, gate } = layout();
  const r = Math.max(2, c * 0.2);
  const full = mode === "direct" && sim.slots.every((s) => s > 0);
  ctx.clearRect(0, 0, W, H);

  // Fila à esquerda do pool
  const rows = Math.max(1, Math.floor((H - 40) / (r * 2.9)));
  const queueW = mode === "pool" ? Math.ceil(sim.queue / rows) * r * 2.9 : 0;
  ctx.fillStyle = "#ffd3a6";
  for (let i = 0; i < sim.queue; i++) {
    const x = gate - 12 - Math.floor(i / rows) * r * 2.9;
    const y = 34 + (i % rows) * r * 2.9;
    if (x < 0) break;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }

  // Requisições a caminho
  ctx.fillStyle = "#f1f8f8";
  const end = Math.max(20, gate - 10 - queueW);
  for (const m of sim.moving) {
    const ease = m.p * m.p;
    const y0 = 34 + m.y * (H - 44);
    const y1 = top + m.y * c * 10;
    ctx.beginPath(); ctx.arc(m.p * end, y0 + (y1 - y0) * ease, r, 0, 7); ctx.fill();
  }

  // Recusadas
  ctx.fillStyle = "#ff6a45";
  for (const f of sim.falling) {
    ctx.globalAlpha = 1 - f.life;
    ctx.beginPath();
    ctx.arc(gate - 10 - f.vx * f.life * W * 0.22, top + f.y * c * 10 + f.life * f.life * 70, r * 1.25, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (mode === "pool") {
    ctx.strokeStyle = "#3d7f8a";
    ctx.lineWidth = 1;
    for (let i = 0; i < 10; i++) {
      const y = top + (i + 0.5) * c;
      ctx.beginPath(); ctx.moveTo(poolX + c * 5, y); ctx.lineTo(dbX, y); ctx.stroke();
    }
    for (let i = 0; i < POOL_SIZE; i++) {
      cell(poolX + Math.floor(i / 10) * c, top + (i % 10) * c, c, sim.slots[i] > 0, "#ffd3a6");
    }
  }
  for (let i = 0; i < DB_MAX; i++) {
    cell(dbX + Math.floor(i / 10) * c, top + (i % 10) * c, c, sim.slots[i] > 0, full ? "#ff6a45" : "#7fe0dc");
  }

  ctx.fillStyle = "#cfe3e5";
  ctx.font = "500 14px Archivo, 'Segoe UI', sans-serif";
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillText(dict.cvClients, 0, 16);
  if (mode === "pool") ctx.fillText(dict.cvPool, poolX, top - 10);
  ctx.textAlign = "right";
  ctx.fillText(dict.cvDb, W, W < 520 ? 16 : top - 10);

  setNumber("n-active", sim.slots.filter((s) => s > 0).length);
  setNumber("n-queue", sim.queue);
  setNumber("n-refused", sim.refused);
  document.getElementById("n-refused").classList.toggle("on", sim.refused > 0);
}

function setNumber(id, n) {
  const el = document.getElementById(id);
  if (el.textContent !== String(n)) el.textContent = n;
}

// Sem animação: avança a simulação até o auge do pico e desenha um quadro parado.
function drawPeak() {
  reset();
  sim.lastSpike = 0;
  for (let i = 0; i < 60; i++) step(1 / 60);
  spike();
  for (let i = 0; i < 115; i++) step(1 / 60);
  draw();
}

function setMode(next) {
  mode = next;
  document.getElementById("mode-direct").setAttribute("aria-pressed", String(next === "direct"));
  document.getElementById("mode-pool").setAttribute("aria-pressed", String(next === "pool"));
  if (still) drawPeak(); else { reset(); draw(); }
}

document.getElementById("mode-direct").addEventListener("click", () => setMode("direct"));
document.getElementById("mode-pool").addEventListener("click", () => setMode("pool"));
document.getElementById("storm").addEventListener("click", () => { if (still) drawPeak(); else spike(); });

const sizer = new ResizeObserver(() => {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = canvas.clientWidth;
  H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
});

if (still) drawPeak();
else {
  reset();
  for (let i = 0; i < 60; i++) step(1 / 60);
}
sizer.observe(canvas);

if (!still) {
  let last = 0;
  let frame = 0;
  const loop = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    step(dt);
    draw();
    frame = requestAnimationFrame(loop);
  };
  // Só anima enquanto a simulação está na tela
  const watcher = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry.isIntersecting) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  });
  watcher.observe(canvas);
}
