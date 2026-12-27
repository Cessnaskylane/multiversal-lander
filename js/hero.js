const ART_W = 1280;
const ART_H = 720;
const LETTERS = [
  { src: "./assets/mockup02/letter-m.png", x: 352, y: 470, w: 90, h: 57 },
  { src: "./assets/mockup02/letter-u.png", x: 466, y: 470, w: 23, h: 30 },
  { src: "./assets/mockup02/letter-l1.png", x: 512, y: 471, w: 21, h: 30 },
  { src: "./assets/mockup02/letter-t.png", x: 553, y: 471, w: 22, h: 29 },
  { src: "./assets/mockup02/letter-i.png", x: 597, y: 470, w: 7, h: 31 },
  { src: "./assets/mockup02/letter-v.png", x: 626, y: 471, w: 26, h: 30 },
  { src: "./assets/mockup02/letter-e.png", x: 672, y: 471, w: 21, h: 29 },
  { src: "./assets/mockup02/letter-r.png", x: 716, y: 471, w: 21, h: 30 },
  { src: "./assets/mockup02/letter-s.png", x: 758, y: 471, w: 20, h: 29 },
  { src: "./assets/mockup02/letter-a.png", x: 799, y: 470, w: 26, h: 31 },
  { src: "./assets/mockup02/letter-l2.png", x: 847, y: 470, w: 21, h: 30 },
];

const stage = document.getElementById("stage");
const field = document.getElementById("field");
const center = document.getElementById("center");

const letterEls = LETTERS.map((letter) => {
  const img = document.createElement("img");
  img.className = "letter";
  img.src = letter.src;
  img.alt = "";
  img.style.left = `${(letter.x / ART_W) * 100}%`;
  img.style.top = `${(letter.y / ART_H) * 100}%`;
  img.style.width = `${(letter.w / ART_W) * 100}%`;
  img.style.height = `${(letter.h / ART_H) * 100}%`;
  stage.appendChild(img);
  return img;
});

function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}
function easeInOutQuint(t) {
  t = clamp01(t);
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}
function easeInOutCubic(t) {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const BLACK_BEAT = 0.45;
const CENTER_START = BLACK_BEAT;
const CENTER_DUR = 2.1;
const CENTER_END = CENTER_START + CENTER_DUR;
const HOLD = 0.4;
const FIELD_START = CENTER_END + HOLD;
const FIELD_DUR = 1.8;
const FIELD_END = FIELD_START + FIELD_DUR;
const LETTER_START = FIELD_END + 0.28;
const LETTER_STAGGER = 0.07;
const LETTER_DUR = 0.32;
const SETTLED = LETTER_START + LETTER_STAGGER * (LETTERS.length - 1) + LETTER_DUR;

const state = {
  time: 0,
  forcedTime: null,
  paused: false,
  last: performance.now(),
};

function sceneTime() {
  return state.forcedTime == null ? state.time : state.forcedTime;
}

function applyFrame(t) {
  const centerFade = easeInOutQuint(clamp01((t - CENTER_START) / CENTER_DUR));
  const fieldFade = easeInOutQuint(clamp01((t - FIELD_START) / FIELD_DUR));
  center.style.opacity = String(centerFade);
  center.style.transform = "none";
  field.style.opacity = String(fieldFade);
  field.style.transform = "none";

  letterEls.forEach((el, i) => {
    const start = LETTER_START + i * LETTER_STAGGER;
    const fade = easeInOutCubic(clamp01((t - start) / LETTER_DUR));
    el.style.opacity = String(fade);
    el.style.transform = "none";
  });
}

function tick(now) {
  const dt = Math.min(0.05, (now - state.last) / 1000);
  state.last = now;
  if (!state.paused && state.forcedTime == null) state.time += dt;
  applyFrame(sceneTime());
  requestAnimationFrame(tick);
}

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
if (reduced) state.forcedTime = SETTLED + 0.2;

window.multiversalHero = {
  ready: true,
  setTime(t) {
    state.forcedTime = t;
    applyFrame(t);
  },
  play() {
    state.forcedTime = null;
    state.paused = false;
    state.last = performance.now();
  },
  pause() {
    state.paused = true;
  },
  getTime() {
    return sceneTime();
  },
  settledAt: SETTLED,
  marks: {
    black: BLACK_BEAT * 0.5,
    middle: CENTER_END + HOLD * 0.5,
    planets: LETTER_START + LETTER_STAGGER * 4,
    settled: SETTLED + 0.2,
  },
};

applyFrame(sceneTime());
requestAnimationFrame(tick);
