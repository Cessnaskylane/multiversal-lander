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
function easeOutQuint(t) {
  t = clamp01(t);
  return 1 - Math.pow(1 - t, 5);
}
function easeOutCubic(t) {
  t = clamp01(t);
  return 1 - Math.pow(1 - t, 3);
}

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
  const centerFade = easeOutQuint(clamp01(t / 1.0));
  const fieldFade = easeOutQuint(clamp01((t - 0.9) / 0.8));
  center.style.opacity = String(centerFade);
  field.style.opacity = String(fieldFade);

  letterEls.forEach((el, i) => {
    const start = 1.6 + i * 0.07;
    const fade = easeOutCubic(clamp01((t - start) / 0.28));
    el.style.opacity = String(fade);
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
if (reduced) state.forcedTime = 3.2;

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
};

applyFrame(sceneTime());
requestAnimationFrame(tick);
