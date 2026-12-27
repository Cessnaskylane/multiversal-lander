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

// The opening is still pulling back at 6.8s, and the center planet covers the
// mockup title band until about 7.6s. Start the letters once that band is clear.
const LETTER_START = 7.6;
const LETTER_STAGGER = 0.07;
const LETTER_DUR = 0.32;

const stage = document.getElementById("stage");
const video = document.getElementById("opening");
const fallback = document.getElementById("fallback");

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
function easeInOutCubic(t) {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const state = {
  fallback: false,
  ended: false,
};

function applyLetters(time) {
  letterEls.forEach((el, i) => {
    const start = LETTER_START + i * LETTER_STAGGER;
    const fade = state.ended ? 1 : easeInOutCubic(clamp01((time - start) / LETTER_DUR));
    el.style.opacity = String(fade);
    el.style.transform = "none";
  });
}

function currentTitleTime() {
  if (state.fallback || state.ended) return Math.max(video.duration || 10, LETTER_START + 2);
  return video.currentTime || 0;
}

function tick() {
  applyLetters(currentTitleTime());
  requestAnimationFrame(tick);
}

function showFallback() {
  if (state.fallback) return;
  state.fallback = true;
  state.ended = true;
  video.classList.remove("ready");
  video.style.display = "none";
  fallback.classList.add("show");
  applyLetters(10);
}

function markReady() {
  if (state.fallback) return;
  video.classList.add("ready");
}

async function playOpening() {
  if (state.fallback) return;
  try {
    video.muted = true;
    await video.play();
    markReady();
  } catch (err) {
    showFallback();
  }
}

async function replay() {
  if (state.fallback) {
    state.ended = true;
    applyLetters(10);
    return;
  }
  state.ended = false;
  applyLetters(0);
  try {
    video.currentTime = 0;
    await video.play();
    markReady();
  } catch (err) {
    showFallback();
  }
}

video.addEventListener("playing", markReady);
video.addEventListener("loadeddata", markReady);
video.addEventListener("ended", () => {
  state.ended = true;
  applyLetters(video.duration || 10);
});
video.addEventListener("error", showFallback);
video.querySelector("source").addEventListener("error", showFallback);

stage.addEventListener("click", () => {
  replay();
});
window.addEventListener("keydown", (event) => {
  if (event.code === "Space" || event.key === "r" || event.key === "R") {
    event.preventDefault();
    replay();
  }
});

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
if (reduced) {
  video.autoplay = false;
  video.addEventListener("loadedmetadata", () => {
    video.currentTime = Math.max(0, (video.duration || 10) - 0.05);
    state.ended = true;
    markReady();
    applyLetters(10);
  }, { once: true });
} else {
  playOpening();
}

window.multiversalHero = {
  ready: true,
  replay,
  getTime() {
    return currentTitleTime();
  },
  letterStart: LETTER_START,
};

applyLetters(0);
requestAnimationFrame(tick);
