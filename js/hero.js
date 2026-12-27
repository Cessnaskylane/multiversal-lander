import * as THREE from "three";
import { FontLoader } from "../vendor/three/addons/loaders/FontLoader.js";
import { TextGeometry } from "../vendor/three/addons/geometries/TextGeometry.js";
import { RoomEnvironment } from "../vendor/three/addons/environments/RoomEnvironment.js";

const canvas = document.getElementById("stage");
const clock = new THREE.Clock();

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.setClearColor(0x040812, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x050914, 0.018);

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 120);
camera.position.set(0, 0.08, 7.15);

const loader = new THREE.TextureLoader();
const loadTex = (url, srgb = true) =>
  new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        resolve(tex);
      },
      undefined,
      reject
    );
  });

const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
window.addEventListener("pointermove", (e) => {
  pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
});

const EARTH_R = 1.34;
const SUN_DIR = new THREE.Vector3(0.48, 0.34, 0.81).normalize();

function makeStarfield() {
  const count = 2800;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 28 + Math.random() * 42;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
    sizes[i] = Math.random() < 0.08 ? 2.4 : 0.7 + Math.random() * 1.1;
    const warm = Math.random();
    colors[i * 3] = 0.78 + warm * 0.22;
    colors[i * 3 + 1] = 0.82 + warm * 0.12;
    colors[i * 3 + 2] = 0.95 - warm * 0.18;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute float size;
      attribute vec3 color;
      varying vec3 vColor;
      uniform float uTime;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float twinkle = 0.72 + 0.28 * sin(uTime * 1.4 + position.x * 12.0 + position.y * 7.0);
        gl_PointSize = size * twinkle * (180.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.08, d);
        gl_FragColor = vec4(vColor, a);
      }
    `,
  });
  return new THREE.Points(geo, mat);
}

function makeBackground() {
  const geo = new THREE.SphereGeometry(70, 32, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSun: { value: SUN_DIR.clone() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uSun;
      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y * 0.5 + 0.5;
        vec3 deep = vec3(0.016, 0.031, 0.071);
        vec3 mid = vec3(0.039, 0.071, 0.133);
        vec3 col = mix(deep, mid, pow(h, 1.15));
        float sun = pow(max(dot(dir, normalize(uSun)), 0.0), 18.0);
        float glow = pow(max(dot(dir, normalize(uSun)), 0.0), 4.0);
        col += vec3(1.0, 0.72, 0.38) * sun * 0.72;
        col += vec3(0.72, 0.42, 0.18) * glow * 0.24;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function makeSunSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(128, 128, 4, 128, 128, 128);
  grd.addColorStop(0, "rgba(255, 236, 196, 0.95)");
  grd.addColorStop(0.18, "rgba(255, 196, 112, 0.45)");
  grd.addColorStop(0.45, "rgba(214, 132, 58, 0.12)");
  grd.addColorStop(1, "rgba(0, 0, 0, 0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.9,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.copy(SUN_DIR).multiplyScalar(18);
  sprite.scale.set(11.5, 11.5, 1);
  return sprite;
}

function earthMaterial(map, clouds, bump, spec, rim) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uClouds: { value: clouds },
      uBump: { value: bump },
      uSpec: { value: spec },
      uSun: { value: SUN_DIR.clone() },
      uRim: { value: new THREE.Color(rim) },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform sampler2D uClouds;
      uniform sampler2D uBump;
      uniform sampler2D uSpec;
      uniform vec3 uSun;
      uniform vec3 uRim;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        vec3 n = normalize(vNormal);
        float bump = texture2D(uBump, vUv).r;
        vec3 albedo = texture2D(uMap, vUv).rgb;
        vec2 cuv = vUv + vec2(uTime * 0.0045, 0.0);
        float cloud = texture2D(uClouds, cuv).a;
        vec3 cloudCol = texture2D(uClouds, cuv).rgb;
        albedo = mix(albedo, cloudCol, cloud * 0.82);

        vec3 viewDir = normalize(cameraPosition - vWorld);
        vec3 sun = normalize(uSun);
        float ndl = dot(n, sun);
        float day = smoothstep(-0.42, 0.22, ndl);
        float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);

        float specMask = texture2D(uSpec, vUv).r * (1.0 - cloud);
        vec3 halfV = normalize(sun + viewDir);
        float spec = pow(max(dot(n, halfV), 0.0), mix(18.0, 64.0, specMask)) * specMask * day;

        float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 2.6);
        vec3 color = albedo * (0.22 + 0.78 * day) * (0.90 + 0.10 * wrap);
        color += vec3(1.0, 0.93, 0.78) * spec * 0.55;
        color += uRim * fres * (0.34 + 0.66 * day) * 0.72;
        color *= 0.96 + bump * 0.08;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

function atmosphereMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uSun: { value: SUN_DIR.clone() },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uSun;
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fres = pow(0.62 - dot(n, viewDir), 3.1);
        float day = smoothstep(-0.25, 0.45, dot(n, normalize(uSun)));
        gl_FragColor = vec4(uColor, clamp(fres, 0.0, 1.0) * (0.40 + 0.60 * day) * 0.72);
      }
    `,
  });
}

function makeEarth(maps, rim, spin) {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(EARTH_R, 96, 72);
  const mat = earthMaterial(maps.map, maps.clouds, maps.bump, maps.spec, rim);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.y = spin;
  group.add(mesh);

  const cloudMesh = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R * 1.018, 80, 60),
    new THREE.MeshLambertMaterial({
      map: maps.clouds,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  group.add(cloudMesh);

  const atmos = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R * 1.042, 64, 48),
    atmosphereMaterial(rim)
  );
  atmos.renderOrder = 2;
  group.add(atmos);

  group.userData = { mesh, cloudMesh, atmos, mat, spinRate: 0.045 + Math.random() * 0.02 };
  return group;
}

function makeGoldMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0xe8c98a,
    metalness: 0.9,
    roughness: 0.27,
    envMapIntensity: 0.92,
    emissive: 0x4a3410,
    emissiveIntensity: 0.14,
  });
}

function makeFlare() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, "rgba(255, 244, 214, 1)");
  grd.addColorStop(0.12, "rgba(255, 214, 140, 0.7)");
  grd.addColorStop(0.35, "rgba(232, 168, 72, 0.18)");
  grd.addColorStop(1, "rgba(0, 0, 0, 0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.85, 1.85, 1);
  sprite.position.set(0.06, -0.04, 1.92);
  return sprite;
}

function buildLogo(font) {
  const text = "MULTIVERSAL";
  const size = 0.60;
  const depth = 0.105;
  const group = new THREE.Group();
  const gold = makeGoldMaterial();
  const letters = [];
  const advances = [];
  let total = 0;
  for (const ch of text) {
    const glyph = font.data.glyphs[ch];
    const adv = (glyph.ha / font.data.resolution) * size * 1.02;
    advances.push(adv);
    total += adv;
  }
  const wrapR = 4.25;
  const frontZ = 1.82;
  let cursor = -total / 2;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const geo = new TextGeometry(ch, {
      font,
      size,
      depth,
      curveSegments: 10,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.012,
      bevelOffset: 0,
      bevelSegments: 3,
    });
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const w = bb.max.x - bb.min.x;
    const h = bb.max.y - bb.min.y;
    geo.translate(-(bb.min.x + w / 2), -(bb.min.y + h / 2), -depth / 2);
    const mesh = new THREE.Mesh(geo, gold);
    const mid = cursor + advances[i] / 2;
    const theta = mid / wrapR;
    mesh.userData.theta = theta;
    mesh.userData.base = new THREE.Vector3(
      Math.sin(theta) * wrapR,
      0,
      frontZ + (Math.cos(theta) - 1) * wrapR
    );
    mesh.position.copy(mesh.userData.base);
    // Follow the equatorial arc, but keep each letter facing the camera.
    mesh.rotation.y = theta * 0.42;
    mesh.rotation.x = 0;
    mesh.rotation.z = 0;
    group.add(mesh);
    letters.push(mesh);
    cursor += advances[i];
  }
  group.rotation.set(0, 0, 0);
  group.position.set(0, 0, 0);
  group.userData.letters = letters;
  group.userData.gold = gold;
  return group;
}

function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function easeOutQuint(t) {
  t = clamp01(t);
  return 1 - Math.pow(1 - t, 5);
}
function easeOutExpo(t) {
  t = clamp01(t);
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
}
function easeInOutQuint(t) {
  t = clamp01(t);
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}
function smootherstep(t) {
  t = clamp01(t);
  return t * t * t * (t * (t * 6 - 15) + 10);
}
const state = {
  ready: false,
  paused: false,
  time: 0,
  forcedTime: null,
};

function sceneTime() {
  return state.forcedTime == null ? state.time : state.forcedTime;
}

async function boot() {
  const [
    classic,
    sepia,
    teal,
    bump,
    spec,
    cloudsC,
    cloudsS,
    cloudsT,
    font,
  ] = await Promise.all([
    loadTex("./assets/earth/classic.jpg"),
    loadTex("./assets/earth/sepia.jpg"),
    loadTex("./assets/earth/teal.jpg"),
    loadTex("./assets/earth/bump.jpg", false),
    loadTex("./assets/earth/specular.jpg", false),
    loadTex("./assets/earth/clouds-classic.png"),
    loadTex("./assets/earth/clouds-sepia.png"),
    loadTex("./assets/earth/clouds-teal.png"),
    new Promise((resolve, reject) => {
      new FontLoader().load("./assets/fonts/montserrat-black.typeface.json", resolve, undefined, reject);
    }),
  ]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  scene.add(makeBackground());
  const stars = makeStarfield();
  scene.add(stars);
  scene.add(makeSunSprite());

  const hemi = new THREE.HemisphereLight(0xc9d6f0, 0x2a1c10, 0.72);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe2b0, 2.45);
  key.position.copy(SUN_DIR).multiplyScalar(8);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fc0e0, 0.55);
  fill.position.set(-4, -1, 3);
  scene.add(fill);
  const logoKey = new THREE.PointLight(0xffe6b8, 28, 14, 2);
  logoKey.position.set(0.35, 0.25, 3.6);
  scene.add(logoKey);
  const logoFill = new THREE.DirectionalLight(0xfff1d2, 1.15);
  logoFill.position.set(-1.2, 1.4, 4.2);
  scene.add(logoFill);

  const earthClassic = makeEarth(
    { map: classic, clouds: cloudsC, bump, spec },
    0xf0e2c4,
    0.55
  );
  const earthSepia = makeEarth(
    { map: sepia, clouds: cloudsS, bump, spec },
    0xffc078,
    2.1
  );
  const earthTeal = makeEarth(
    { map: teal, clouds: cloudsT, bump, spec },
    0x8ee0dc,
    3.6
  );
  scene.add(earthClassic, earthSepia, earthTeal);

  const logo = buildLogo(font);
  scene.add(logo);
  const flare = makeFlare();
  scene.add(flare);

  const startClassic = new THREE.Vector3(0, 0, 0);
  const startSepia = new THREE.Vector3(0, 0, -2.85);
  const startTeal = new THREE.Vector3(0, 0, -5.7);
  const endClassic = new THREE.Vector3(0.0, 0.0, 0.18);
  const endSepia = new THREE.Vector3(-1.78, 0.12, -0.82);
  const endTeal = new THREE.Vector3(1.78, -0.12, -0.82);

  function applyFrame(t) {
    const reveal = easeInOutQuint(clamp01((t - 1.35) / 5.35));
    const settle = easeOutQuint(clamp01((t - 5.55) / 2.15));
    const logoT = easeOutExpo(clamp01((t - 4.15) / 2.55));
    const drift = Math.max(0, t - 7.55);

    earthClassic.position.lerpVectors(startClassic, endClassic, reveal);
    earthSepia.position.lerpVectors(startSepia, endSepia, reveal);
    earthTeal.position.lerpVectors(startTeal, endTeal, reveal);

    const rearVisible = reveal > 0.015;
    earthSepia.visible = rearVisible;
    earthTeal.visible = rearVisible;
    earthSepia.userData.atmos.visible = reveal > 0.16;
    earthTeal.userData.atmos.visible = reveal > 0.16;

    const orbit = reveal * (1 - settle) * 0.34 + Math.sin(drift * 0.11) * 0.018;
    const camZ = lerp(6.35, 7.38, reveal);
    const floatY = Math.sin(drift * 0.16) * 0.018 + Math.sin(drift * 0.07) * 0.01;
    const camY = lerp(0.04, 0.08, reveal) * (1 - settle * 0.35) + floatY;
    camera.position.set(
      Math.sin(orbit) * camZ + pointer.x * 0.16,
      camY + pointer.y * -0.08,
      Math.cos(orbit) * camZ
    );
    camera.lookAt(0, 0.0, lerp(0, -0.22, reveal) * (1 - settle * 0.55));

    const spinT = t;
    earthClassic.userData.mesh.rotation.y = 0.55 + spinT * 0.048;
    earthSepia.userData.mesh.rotation.y = 2.1 + spinT * 0.042;
    earthTeal.userData.mesh.rotation.y = 3.6 + spinT * 0.044;
    earthClassic.userData.cloudMesh.rotation.y = spinT * 0.062;
    earthSepia.userData.cloudMesh.rotation.y = 0.4 + spinT * 0.055;
    earthTeal.userData.cloudMesh.rotation.y = 0.8 + spinT * 0.058;
    earthClassic.userData.mat.uniforms.uTime.value = spinT;
    earthSepia.userData.mat.uniforms.uTime.value = spinT;
    earthTeal.userData.mat.uniforms.uTime.value = spinT;
    stars.material.uniforms.uTime.value = spinT;

    const sweep = smootherstep(logoT);
    logo.rotation.set(0, lerp(0.28, 0, sweep), 0);
    logo.position.set(0, 0, lerp(-0.55, 0, sweep));
    logo.scale.setScalar(lerp(0.965, 1, sweep));
    logo.userData.letters.forEach((mesh) => {
      const base = mesh.userData.base;
      const theta = mesh.userData.theta;
      mesh.position.set(
        lerp(base.x * 1.08, base.x, sweep),
        0,
        lerp(base.z - 0.28, base.z, sweep)
      );
      mesh.rotation.set(0, lerp(theta * 0.42 + 0.12, theta * 0.42, sweep), 0);
      mesh.scale.setScalar(1);
      mesh.visible = true;
    });
    logo.visible = logoT > 0.004;
    logo.userData.gold.transparent = logoT < 0.999;
    logo.userData.gold.opacity = easeOutQuint(logoT);
    flare.material.opacity = easeOutQuint(logoT) * (0.42 + 0.08 * Math.sin(t * 1.6));
    flare.position.set(0, 0, 1.96);
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  window.addEventListener("resize", resize);

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) state.forcedTime = 8.6;

  state.ready = true;
  window.multiversalHero = {
    ready: true,
    setTime(t) {
      state.forcedTime = t;
      applyFrame(t);
      renderer.render(scene, camera);
    },
    play() {
      state.forcedTime = null;
      state.paused = false;
    },
    pause() {
      state.paused = true;
    },
    getTime() {
      return sceneTime();
    },
  };

  function tick() {
    requestAnimationFrame(tick);
    const dt = clock.getDelta();
    pointer.x += (pointer.tx - pointer.x) * 0.045;
    pointer.y += (pointer.ty - pointer.y) * 0.045;
    if (!state.paused && state.forcedTime == null) state.time += dt;
    applyFrame(sceneTime());
    renderer.render(scene, camera);
  }
  applyFrame(sceneTime());
  renderer.render(scene, camera);
  tick();
}

boot().catch((err) => {
  console.error(err);
  window.multiversalHeroError = String(err && err.stack ? err.stack : err);
});
