import * as THREE from "three";

const canvas = document.getElementById("stage");
const wordmark = document.getElementById("wordmark");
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
renderer.toneMappingExposure = 1.02;
renderer.setClearColor(0x000000, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 160);
camera.position.set(0, 0.08, 8.35);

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

const CENTER_R = 1.18;
const SIDE_R = 0.92;
const RIM_DIR = new THREE.Vector3(0.78, 0.34, -0.18).normalize();

const LETTERS = "MULTIVERSAL".split("");
wordmark.replaceChildren(
  ...LETTERS.map((ch) => {
    const span = document.createElement("span");
    span.textContent = ch;
    return span;
  })
);
const letterEls = [...wordmark.querySelectorAll("span")];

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
function easeOutCubic(t) {
  t = clamp01(t);
  return 1 - Math.pow(1 - t, 3);
}

function makeStarfield() {
  const mat = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec2 uResolution;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float starLayer(vec2 uv, float density, float threshold, float radius) {
        vec2 grid = uv * density;
        vec2 id = floor(grid);
        vec2 f = fract(grid) - 0.5;
        float h = hash(id);
        float present = step(threshold, h);
        vec2 offset = vec2(hash(id + 1.7), hash(id + 4.3)) - 0.5;
        float d = length(f - offset * 0.72);
        float core = smoothstep(radius, 0.0, d);
        float mag = 0.22 + hash(id + 8.1) * 0.78;
        float twinkle = 0.92 + 0.08 * sin(uTime * 0.7 + h * 18.0);
        return present * core * mag * twinkle;
      }

      void main() {
        vec2 uv = vUv;
        uv.x *= uResolution.x / max(uResolution.y, 1.0);

        float fine = starLayer(uv, 92.0, 0.78, 0.085);
        float mid = starLayer(uv + 17.2, 54.0, 0.86, 0.070);
        float bright = starLayer(uv + 41.8, 28.0, 0.955, 0.055);

        float tint = hash(floor(uv * 54.0) + 3.7);
        vec3 cool = vec3(0.72, 0.84, 1.0);
        vec3 warm = vec3(1.0, 0.90, 0.74);
        vec3 neutral = vec3(0.90, 0.93, 0.98);
        vec3 col = mix(neutral, cool, step(0.78, tint));
        col = mix(col, warm, step(tint, 0.16));

        float stars = fine * 0.55 + mid * 0.78 + bright * 1.15;
        vec3 color = col * stars;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  mesh.userData.mat = mat;
  return mesh;
}

function makeFlare() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0 },
      uBreath: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uBreath;
      varying vec2 vUv;
      void main() {
        float x = vUv.x;
        vec3 cyan = vec3(0.431, 0.776, 1.0);
        vec3 ice = vec3(0.604, 0.847, 1.0);
        vec3 gold = vec3(0.957, 0.725, 0.451);
        vec3 amber = vec3(0.851, 0.553, 0.271);
        vec3 left = mix(cyan, ice, smoothstep(0.0, 0.42, x));
        vec3 right = mix(gold, amber, smoothstep(0.58, 1.0, x));
        vec3 col = mix(left, right, smoothstep(0.36, 0.64, x));

        float y = abs(vUv.y - 0.5);
        float core = exp(-y * y * 980.0);
        float bloom = exp(-y * y * 42.0);
        float streak = exp(-y * y * 180.0);
        float edge = smoothstep(0.0, 0.035, x) * smoothstep(1.0, 0.965, x);
        float intensity = (core * 0.78 + streak * 0.28 + bloom * 0.22) * edge * uOpacity * uBreath;
        gl_FragColor = vec4(col, intensity);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(28, 2.4), mat);
  mesh.position.set(0, 0, -1.55);
  mesh.renderOrder = -1;
  mesh.userData.mat = mat;
  return mesh;
}

function earthMaterial(maps, rim) {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uMap: { value: maps.map },
      uClouds: { value: maps.clouds },
      uBump: { value: maps.bump },
      uNormal: { value: maps.normal },
      uRimDir: { value: RIM_DIR.clone() },
      uRim: { value: new THREE.Color(rim) },
      uOpacity: { value: 0 },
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
      uniform sampler2D uNormal;
      uniform vec3 uRimDir;
      uniform vec3 uRim;
      uniform float uOpacity;
      uniform float uCloudShift;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying vec3 vTangent;
      varying vec3 vBitangent;

      void main() {
        vec3 nTex = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
        vec3 n = normalize(
          vTangent * nTex.x * 0.42 +
          vBitangent * nTex.y * 0.42 +
          vNormal * nTex.z
        );

        vec3 src = texture2D(uMap, vUv).rgb;
        float luma = dot(src, vec3(0.2126, 0.7152, 0.0722));
        vec3 ocean = vec3(0.062, 0.070, 0.082);
        vec3 land = vec3(0.62, 0.58, 0.51);
        vec3 graded = mix(ocean, land, smoothstep(0.14, 0.70, luma));
        graded *= 0.78 + luma * 0.55;

        vec2 cuv = vUv + vec2(uCloudShift, 0.0);
        vec4 cloudSample = texture2D(uClouds, cuv);
        float cloud = smoothstep(0.10, 0.74, cloudSample.a);
        float cloudLuma = dot(cloudSample.rgb, vec3(0.30, 0.50, 0.20));
        vec3 cloudCol = vec3(0.70, 0.68, 0.62) * (0.62 + cloudLuma * 0.48);
        vec3 surface = mix(graded, cloudCol, cloud * 0.78);

        vec3 viewDir = normalize(cameraPosition - vWorld);
        vec3 rimDir = normalize(uRimDir);
        float ndv = max(dot(normalize(vNormal), viewDir), 0.0);
        float back = smoothstep(-0.25, 0.62, dot(n, rimDir));
        float face = 0.34 + 0.40 * ndv;
        float shade = face + back * 0.14;
        float bump = texture2D(uBump, vUv).r;

        vec3 color = surface * shade;
        color *= 0.96 + bump * 0.08;

        float fres = pow(1.0 - ndv, 5.6);
        float rimLit = smoothstep(-0.05, 0.55, dot(normalize(vNormal), rimDir));
        color += uRim * fres * (0.18 + 0.82 * rimLit) * 0.95;

        gl_FragColor = vec4(color, uOpacity);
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
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uRimDir: { value: RIM_DIR.clone() },
      uOpacity: { value: 0 },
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
      uniform vec3 uRimDir;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float ndv = max(dot(n, viewDir), 0.0);
        float limb = pow(1.0 - ndv, 8.8);
        float rimLit = smoothstep(-0.12, 0.58, dot(n, normalize(uRimDir)));
        float alpha = limb * (0.10 + 0.90 * rimLit) * 0.55 * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function makeEarth(maps, rim, radius, spin) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 96), earthMaterial(maps, rim));
  mesh.rotation.y = spin;
  group.add(mesh);

  const atmos = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.018, 96, 72),
    atmosphereMaterial(rim)
  );
  atmos.renderOrder = 2;
  group.add(atmos);

  group.userData = { mesh, atmos, radius };
  return group;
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

function placeWordmark(centerEarth) {
  const bottom = new THREE.Vector3(0, -CENTER_R * centerEarth.scale.x - 0.02, 0);
  centerEarth.localToWorld(bottom);
  bottom.project(camera);
  const y = (1 - bottom.y) * 0.5 * window.innerHeight;
  const gap = Math.max(28, window.innerHeight * 0.045);
  wordmark.style.top = `${Math.round(y + gap)}px`;
}

async function boot() {
  const [map, bump, normal, clouds] = await Promise.all([
    loadTex("./assets/earth/classic.jpg"),
    loadTex("./assets/earth/bump.jpg", false),
    loadTex("./assets/earth/normal.jpg", false),
    loadTex("./assets/earth/clouds.webp"),
  ]);

  const stars = makeStarfield();
  scene.add(stars);

  const flare = makeFlare();
  scene.add(flare);

  const shared = { map, bump, normal, clouds };
  const earthCenter = makeEarth({ ...shared, cloudShift: 0.0 }, 0xc5d8ee, CENTER_R, 0.92);
  const earthLeft = makeEarth({ ...shared, cloudShift: 0.21 }, 0xb7cce4, SIDE_R, 2.18);
  const earthRight = makeEarth({ ...shared, cloudShift: 0.43 }, 0xe4c49a, SIDE_R, 3.62);

  earthCenter.position.set(0, 0, 0);
  earthLeft.position.set(-2.78, 0, -0.18);
  earthRight.position.set(2.78, 0, -0.18);
  scene.add(earthCenter, earthLeft, earthRight);

  const rig = new THREE.Group();
  // Planets stay on the world equator; the rig only scales to fit the viewport.
  scene.add(rig);

  function setEarthFade(earth, fade) {
    const opacity = fade;
    earth.userData.mesh.material.uniforms.uOpacity.value = opacity;
    earth.userData.atmos.material.uniforms.uOpacity.value = opacity;
    earth.userData.mesh.material.depthWrite = opacity > 0.98;
    earth.visible = opacity > 0.001;
    const s = lerp(0.97, 1.0, fade);
    earth.scale.setScalar(s);
    earth.position.y = 0;
  }

  function applyLetters(t) {
    letterEls.forEach((el, i) => {
      const start = 1.65 + i * 0.07;
      const fade = easeOutCubic(clamp01((t - start) / 0.32));
      el.style.opacity = String(fade);
      el.style.filter = `blur(${(1 - fade) * 4}px)`;
    });
  }

  function fitRig() {
    const aspect = window.innerWidth / window.innerHeight;
    const fit = Math.min(1, aspect / 1.42);
    earthCenter.userData.fit = fit;
    earthLeft.userData.fit = fit;
    earthRight.userData.fit = fit;
    flare.scale.set(Math.max(1, 1 / Math.max(aspect, 0.7)), 1, 1);
  }

  function applyFrame(t) {
    const centerFade = easeOutQuint(clamp01((t - 0.2) / 1.1));
    const sideFade = easeOutQuint(clamp01((t - 0.85) / 1.0));
    const flareFade = easeOutQuint(clamp01((t - 0.85) / 1.0));
    const settled = t > 2.7;
    const breath = settled ? 0.96 + 0.04 * Math.sin((t - 2.7) * 0.55) : 1;

    setEarthFade(earthCenter, centerFade);
    setEarthFade(earthLeft, sideFade);
    setEarthFade(earthRight, sideFade);

    const fit = earthCenter.userData.fit || 1;
    earthCenter.scale.multiplyScalar(fit);
    earthLeft.scale.multiplyScalar(fit);
    earthRight.scale.multiplyScalar(fit);

    flare.userData.mat.uniforms.uOpacity.value = flareFade;
    flare.userData.mat.uniforms.uBreath.value = breath;
    flare.position.y = 0;
    flare.visible = flareFade > 0.001;

    stars.material.uniforms.uTime.value = t;
    applyLetters(t);
    placeWordmark(earthCenter);
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.lookAt(0, -0.42, 0);
    renderer.setSize(w, h, false);
    stars.material.uniforms.uResolution.value.set(w, h);
    fitRig();
    applyFrame(sceneTime());
  }
  window.addEventListener("resize", resize);

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) state.forcedTime = 3.4;

  camera.lookAt(0, -0.42, 0);
  fitRig();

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
    if (!state.paused && state.forcedTime == null) state.time += dt;
    applyFrame(sceneTime());
    renderer.render(scene, camera);
  }
  applyFrame(sceneTime());
  renderer.render(scene, camera);
  tick();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => applyFrame(sceneTime()));
  }
}

boot().catch((err) => {
  console.error(err);
  window.multiversalHeroError = String(err && err.stack ? err.stack : err);
});
