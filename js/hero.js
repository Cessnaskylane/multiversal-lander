import * as THREE from "three";
import { FontLoader } from "../vendor/three/addons/loaders/FontLoader.js";
import { TextGeometry } from "../vendor/three/addons/geometries/TextGeometry.js";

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
renderer.toneMappingExposure = 0.96;
renderer.setClearColor(0x040812, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x050914, 0.012);

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 140);
camera.position.set(0, 0, 6.85);

const loader = new THREE.TextureLoader();
const maxAniso = () => Math.min(8, renderer.capabilities.getMaxAnisotropy());

const loadTex = (url, srgb = true) =>
  new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = maxAniso();
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = true;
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

const EARTH_R = 1.32;
// Gentle front-3/4 key so each globe keeps a full circular silhouette.
const SUN_DIR = new THREE.Vector3(0.34, 0.22, 0.91).normalize();
// Warm upper-right sky glow stays in the corner, independent of the planet key.
const SKY_SUN = new THREE.Vector3(0.78, 0.36, 0.28).normalize();
const FILL_DIR = new THREE.Vector3(-0.58, 0.16, 0.80).normalize();

function makeStarfield() {
  const count = 3200;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 30 + Math.random() * 48;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
    sizes[i] = Math.random() < 0.08 ? 2.6 : 0.85 + Math.random() * 1.15;
    const warm = Math.random();
    colors[i * 3] = 0.76 + warm * 0.22;
    colors[i * 3 + 1] = 0.82 + warm * 0.1;
    colors[i * 3 + 2] = 0.96 - warm * 0.16;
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
        float twinkle = 0.78 + 0.22 * sin(uTime * 1.15 + position.x * 11.0 + position.y * 6.0);
        gl_PointSize = size * twinkle * (160.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.06, d);
        gl_FragColor = vec4(vColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Points(geo, mat);
}

function makeBackground() {
  const geo = new THREE.SphereGeometry(80, 32, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSun: { value: SKY_SUN.clone() },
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
        vec3 deep = vec3(0.008, 0.016, 0.038);
        vec3 mid = vec3(0.018, 0.036, 0.072);
        vec3 col = mix(deep, mid, pow(h, 1.25));
        float sun = pow(max(dot(dir, normalize(uSun)), 0.0), 36.0);
        float glow = pow(max(dot(dir, normalize(uSun)), 0.0), 7.0);
        col += vec3(1.0, 0.74, 0.40) * sun * 0.42;
        col += vec3(0.62, 0.34, 0.14) * glow * 0.10;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function makeSunSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(128, 128, 2, 128, 128, 128);
  grd.addColorStop(0, "rgba(255, 238, 204, 0.92)");
  grd.addColorStop(0.12, "rgba(255, 198, 118, 0.38)");
  grd.addColorStop(0.38, "rgba(196, 118, 52, 0.08)");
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
    opacity: 0.78,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.copy(SKY_SUN).multiplyScalar(22);
  sprite.scale.set(9.2, 9.2, 1);
  return sprite;
}

function earthMaterial(maps, rim) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: maps.map },
      uClouds: { value: maps.clouds },
      uBump: { value: maps.bump },
      uSpec: { value: maps.spec },
      uNormal: { value: maps.normal },
      uSun: { value: SUN_DIR.clone() },
      uFill: { value: FILL_DIR.clone() },
      uRim: { value: new THREE.Color(rim) },
      uTime: { value: 0 },
      uCloudShift: { value: maps.cloudShift || 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying vec3 vTangent;
      varying vec3 vBitangent;
      void main() {
        vUv = uv;
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), n));
        if (length(t) < 0.001) t = normalize(cross(vec3(1.0, 0.0, 0.0), n));
        vec3 b = normalize(cross(n, t));
        vNormal = n;
        vTangent = t;
        vBitangent = b;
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
      uniform sampler2D uNormal;
      uniform vec3 uSun;
      uniform vec3 uFill;
      uniform vec3 uRim;
      uniform float uTime;
      uniform float uCloudShift;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying vec3 vTangent;
      varying vec3 vBitangent;

      void main() {
        vec3 nTex = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
        vec3 n = normalize(
          vTangent * nTex.x * 0.55 +
          vBitangent * nTex.y * 0.55 +
          vNormal * nTex.z
        );

        vec3 albedo = texture2D(uMap, vUv).rgb;
        vec2 cuv = vUv + vec2(uCloudShift + uTime * 0.0038, 0.0);
        vec4 cloudSample = texture2D(uClouds, cuv);
        float cloud = smoothstep(0.08, 0.72, cloudSample.a);
        vec3 cloudCol = cloudSample.rgb;

        vec3 viewDir = normalize(cameraPosition - vWorld);
        vec3 sun = normalize(uSun);
        vec3 fillDir = normalize(uFill);
        float ndl = dot(n, sun);
        float ndf = dot(n, fillDir);
        float ndv = max(dot(normalize(vNormal), viewDir), 0.0);

        // Soft wrap + fill: continents stay readable across the whole globe.
        float key = pow(clamp(ndl * 0.36 + 0.64, 0.0, 1.0), 1.06);
        float fill = clamp(ndf * 0.40 + 0.60, 0.0, 1.0);
        float hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        float shade = clamp(0.50 + key * 0.38 + fill * 0.16 + hemi * 0.05, 0.56, 1.08);
        float form = mix(0.82, 1.0, pow(ndv, 0.40));

        float specMask = texture2D(uSpec, vUv).r * (1.0 - cloud * 0.85);
        vec3 halfV = normalize(sun + viewDir);
        float spec = pow(max(dot(n, halfV), 0.0), mix(90.0, 380.0, specMask));
        spec *= specMask * smoothstep(-0.08, 0.38, ndl);

        float bump = texture2D(uBump, vUv).r;

        vec3 litClouds = cloudCol * shade;
        vec3 surface = mix(albedo, litClouds, cloud * 0.80);

        vec3 color = surface * shade * form;
        color += surface * 0.035;
        color += vec3(1.0, 0.97, 0.88) * spec * 0.46;
        color *= 0.975 + bump * 0.06;

        float fres = pow(1.0 - ndv, 7.4);
        color += uRim * fres * 0.16;

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function atmosphereMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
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
        float ndv = max(dot(n, viewDir), 0.0);
        float limb = pow(1.0 - ndv, 10.5);
        float day = smoothstep(-0.42, 0.48, dot(n, normalize(uSun)));
        float alpha = clamp(limb, 0.0, 1.0) * (0.48 + 0.52 * day) * 0.28;
        gl_FragColor = vec4(uColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function makeEarth(maps, rim, spin, tilt) {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(EARTH_R, 128, 96);
  const mat = earthMaterial(maps, rim);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.y = spin;
  group.add(mesh);

  const atmos = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_R * 1.012, 96, 72),
    atmosphereMaterial(rim)
  );
  atmos.renderOrder = 2;
  group.add(atmos);

  group.rotation.z = tilt;
  group.userData = { mesh, atmos, mat };
  return group;
}

function makeStudioEnvironment() {
  const env = new THREE.Scene();
  env.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(12, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x4a5568, side: THREE.BackSide })
    )
  );
  const strip = (w, h, color, pos, look) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    mesh.position.set(...pos);
    mesh.lookAt(...look);
    env.add(mesh);
  };
  strip(8.5, 0.72, 0xfff8ea, [1.4, 3.2, 4.6], [0, 0, 0]);
  strip(6.4, 2.8, 0xf2ead8, [0.0, 0.4, 6.2], [0, 0, 0]);
  strip(4.6, 0.35, 0xffffff, [-2.8, 1.8, 3.6], [0, 0, 0]);
  strip(5.2, 1.6, 0xd4b07a, [3.8, -0.2, 2.4], [0, 0, 0]);
  strip(6.0, 2.2, 0x8aa0bc, [-3.8, 0.2, -1.4], [0, 0, 0]);
  return env;
}

function makeMetalMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xd8ccb2,
    metalness: 1.0,
    roughness: 0.15,
    envMapIntensity: 1.48,
    clearcoat: 0.08,
    clearcoatRoughness: 0.18,
    reflectivity: 1.0,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
}

function buildLogo(font) {
  const text = "MULTIVERSAL";
  const size = 0.545;
  const depth = 0.034;
  const tracking = 1.12;
  const group = new THREE.Group();
  const metal = makeMetalMaterial();
  const letters = [];
  const advances = [];
  let total = 0;
  for (const ch of text) {
    const glyph = font.data.glyphs[ch];
    const adv = (glyph.ha / font.data.resolution) * size * tracking;
    advances.push(adv);
    total += adv;
  }
  const wrapR = 4.55;
  const frontZ = 1.78;
  let cursor = -total / 2;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const geo = new TextGeometry(ch, {
      font,
      size,
      depth,
      curveSegments: 16,
      bevelEnabled: true,
      bevelThickness: 0.0052,
      bevelSize: 0.0036,
      bevelOffset: 0,
      bevelSegments: 5,
    });
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const w = bb.max.x - bb.min.x;
    const h = bb.max.y - bb.min.y;
    geo.translate(-(bb.min.x + w / 2), -(bb.min.y + h / 2), -depth / 2);
    const mesh = new THREE.Mesh(geo, metal);
    const mid = cursor + advances[i] / 2;
    const theta = mid / wrapR;
    mesh.userData.theta = theta;
    mesh.userData.base = new THREE.Vector3(
      Math.sin(theta) * wrapR,
      0,
      frontZ + (Math.cos(theta) - 1) * wrapR
    );
    mesh.position.copy(mesh.userData.base);
    mesh.rotation.y = theta * 0.38;
    mesh.rotation.x = 0;
    mesh.rotation.z = 0;
    group.add(mesh);
    letters.push(mesh);
    cursor += advances[i];
  }
  group.rotation.set(0, 0, 0);
  group.position.set(0, 0, 0);
  group.userData.letters = letters;
  group.userData.metal = metal;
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
  const [classic, sepia, teal, bump, spec, normal, clouds, font] = await Promise.all([
    loadTex("./assets/earth/classic.jpg"),
    loadTex("./assets/earth/sepia.jpg"),
    loadTex("./assets/earth/teal.jpg"),
    loadTex("./assets/earth/bump.jpg", false),
    loadTex("./assets/earth/specular.jpg", false),
    loadTex("./assets/earth/normal.jpg", false),
    loadTex("./assets/earth/clouds.webp"),
    new Promise((resolve, reject) => {
      new FontLoader().load("./assets/fonts/montserrat-bold.typeface.json", resolve, undefined, reject);
    }),
  ]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(makeStudioEnvironment(), 0.018).texture;
  pmrem.dispose();

  scene.add(makeBackground());
  const stars = makeStarfield();
  scene.add(stars);
  scene.add(makeSunSprite());

  const hemi = new THREE.HemisphereLight(0xc5d4ea, 0x2c261e, 0.64);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe6c4, 2.25);
  key.position.copy(SUN_DIR).multiplyScalar(10);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb7cce4, 0.92);
  fill.position.copy(FILL_DIR).multiplyScalar(8);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffc98a, 1.15);
  rim.position.set(3.4, 1.8, -2.2);
  scene.add(rim);
  const logoKey = new THREE.DirectionalLight(0xfff4de, 2.05);
  logoKey.position.set(2.4, 1.8, 4.4);
  scene.add(logoKey);
  const logoFill = new THREE.DirectionalLight(0xd5deee, 0.72);
  logoFill.position.set(-1.6, 0.3, 4.0);
  scene.add(logoFill);
  const logoRim = new THREE.DirectionalLight(0xffe2b0, 1.05);
  logoRim.position.set(-0.4, 2.2, -1.6);
  scene.add(logoRim);

  const shared = { bump, spec, normal, clouds };
  const earthClassic = makeEarth(
    { ...shared, map: classic, cloudShift: 0.0 },
    0xb9d4ee,
    0.72,
    0.18
  );
  const earthSepia = makeEarth(
    { ...shared, map: sepia, cloudShift: 0.18 },
    0xe8c49a,
    2.05,
    0.12
  );
  const earthTeal = makeEarth(
    { ...shared, map: teal, cloudShift: 0.37 },
    0x8fd4d0,
    3.55,
    0.22
  );
  scene.add(earthClassic, earthSepia, earthTeal);

  const logo = buildLogo(font);
  scene.add(logo);

  const startClassic = new THREE.Vector3(0, 0, 0);
  const startSepia = new THREE.Vector3(0, 0, -2.9);
  const startTeal = new THREE.Vector3(0, 0, -5.8);
  const endClassic = new THREE.Vector3(0.0, 0.0, 0.16);
  const endSepia = new THREE.Vector3(-1.82, 0.0, -0.86);
  const endTeal = new THREE.Vector3(1.82, 0.0, -0.86);

  function applyFrame(t) {
    const reveal = easeInOutQuint(clamp01((t - 1.25) / 5.45));
    const settle = easeOutQuint(clamp01((t - 5.45) / 2.25));
    const logoT = easeOutExpo(clamp01((t - 4.05) / 2.65));
    const drift = Math.max(0, t - 7.6);

    earthClassic.position.lerpVectors(startClassic, endClassic, reveal);
    earthSepia.position.lerpVectors(startSepia, endSepia, reveal);
    earthTeal.position.lerpVectors(startTeal, endTeal, reveal);
    earthClassic.position.y = 0;
    earthSepia.position.y = 0;
    earthTeal.position.y = 0;

    const rearVisible = reveal > 0.015;
    earthSepia.visible = rearVisible;
    earthTeal.visible = rearVisible;
    earthSepia.userData.atmos.visible = reveal > 0.18;
    earthTeal.userData.atmos.visible = reveal > 0.18;

    const camZ = lerp(6.15, 7.42, easeOutQuint(reveal));
    const driftX = Math.sin(drift * 0.1) * 0.028;
    camera.position.set(
      driftX + pointer.x * 0.12,
      pointer.y * -0.04,
      camZ
    );
    camera.lookAt(0, 0.0, lerp(0, -0.2, reveal) * (1 - settle * 0.6));

    const spinT = t;
    earthClassic.userData.mesh.rotation.y = 0.72 + spinT * 0.046;
    earthSepia.userData.mesh.rotation.y = 2.05 + spinT * 0.04;
    earthTeal.userData.mesh.rotation.y = 3.55 + spinT * 0.043;
    earthClassic.userData.mat.uniforms.uTime.value = spinT;
    earthSepia.userData.mat.uniforms.uTime.value = spinT;
    earthTeal.userData.mat.uniforms.uTime.value = spinT;
    stars.material.uniforms.uTime.value = spinT;

    const sweep = smootherstep(logoT);
    logo.rotation.set(0, lerp(0.22, 0, sweep), 0);
    logo.position.set(0, 0, lerp(-0.48, 0, sweep));
    logo.scale.setScalar(lerp(0.972, 1, sweep));
    logo.userData.letters.forEach((mesh) => {
      const base = mesh.userData.base;
      const theta = mesh.userData.theta;
      mesh.position.set(
        lerp(base.x * 1.06, base.x, sweep),
        0,
        lerp(base.z - 0.22, base.z, sweep)
      );
      mesh.rotation.set(0, lerp(theta * 0.38 + 0.08, theta * 0.38, sweep), 0);
      mesh.scale.setScalar(1);
      mesh.visible = true;
    });
    logo.visible = logoT > 0.004;
    logo.userData.metal.transparent = logoT < 0.999;
    logo.userData.metal.opacity = easeOutQuint(logoT);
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
