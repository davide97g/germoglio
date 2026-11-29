import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { setAniso } from "./materials";
import { makeDoll } from "./doll";
import { buildWorld, LZ } from "./world";

await RAPIER.init();

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.prepend(renderer.domElement);
setAniso(renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x3a2c20);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 80);

// warm key light (late afternoon window), cool sky fill, faint warm bounce from the table
const key = new THREE.DirectionalLight(0xffd6a0, 4.0);
key.position.set(-7, 11, 8);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -18; key.shadow.camera.right = 18;
key.shadow.camera.top = 12; key.shadow.camera.bottom = -6;
key.shadow.camera.near = 1; key.shadow.camera.far = 40;
key.shadow.radius = 4;
key.shadow.blurSamples = 20;
key.shadow.bias = -0.0005;
key.shadow.normalBias = 0.02;
key.target.position.set(1, 0, -1);
scene.add(key, key.target);
scene.add(new THREE.HemisphereLight(0xb9d3f0, 0x7a5232, 0.45));
const rim = new THREE.DirectionalLight(0xffb27a, 1.1);
rim.position.set(9, 5, -6);
scene.add(rim);

// ---------- physics ----------
const world = new RAPIER.World({ x: 0, y: -18, z: 0 });
const W = buildWorld(scene, world);

const doll = makeDoll();
scene.add(doll.root);
const HALF = 0.24, RAD = 0.24; // capsule: total height 0.96
const pBody = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-9, 0.6, LZ[1]).lockRotations().setCcdEnabled(true));
const pCol = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RAD).setFriction(0).setDensity(1.2), pBody);
void pCol;
const probeShape = new RAPIER.Capsule(HALF, RAD - 0.02);

// ---------- input ----------
const keys = new Set<string>();
const pressed = new Set<string>();
addEventListener("keydown", (e) => { if (!keys.has(e.code)) pressed.add(e.code); keys.add(e.code); if (e.code === "Space") e.preventDefault(); });
addEventListener("keyup", (e) => keys.delete(e.code));
const down = (...c: string[]) => c.some((k) => keys.has(k));
const hit = (...c: string[]) => c.some((k) => pressed.has(k));

// ---------- state ----------
let layer = 1;
let grounded = false;
let wasGrounded = false;
let lastVy = 0;
let grabbing = false;
let grabOff = 0;
let score = 0;
let landed = 0;
let facing = 0;
const scoreEl = document.getElementById("score")!;
const prizeEl = document.getElementById("prize")!;
const total = W.bubbles.filter((b) => !b.prize).length;
scoreEl.textContent = `bottoni 0/${total}`;

function groundCheck(): boolean {
  const p = pBody.translation();
  for (const ox of [-0.14, 0, 0.14]) {
    const h = world.castRay(new RAPIER.Ray({ x: p.x + ox, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 }), HALF + RAD + 0.07, true, undefined, undefined, undefined, pBody);
    if (h) return true;
  }
  return false;
}

function tryLayer(to: number) {
  if (to < 0 || to > 2) return;
  const p = pBody.translation();
  const blocked = world.intersectionWithShape({ x: p.x, y: p.y + 0.12, z: LZ[to] }, { x: 0, y: 0, z: 0, w: 1 }, probeShape, undefined, undefined, undefined, pBody);
  if (blocked) return;
  layer = to;
  grabbing = false;
  if (grounded) pBody.setLinvel({ x: pBody.linvel().x, y: 3.6, z: pBody.linvel().z }, true);
}

function stepGame(dt: number) {
  grounded = groundCheck();
  const v = pBody.linvel();
  const p = pBody.translation();
  const input = (down("KeyD", "ArrowRight") ? 1 : 0) - (down("KeyA", "ArrowLeft") ? 1 : 0);

  // grab
  const c = W.crate.body.translation();
  const wantGrab = down("ShiftLeft", "ShiftRight", "KeyE");
  if (wantGrab && !grabbing && grounded) {
    const dx = c.x - p.x;
    if (Math.abs(c.z - p.z) < 0.4 && Math.abs(dx) < 0.95 && Math.abs(c.y - p.y) < 0.7) { grabbing = true; grabOff = Math.sign(dx) * 0.68; }
  }
  if (!wantGrab) grabbing = false;
  if (grabbing && Math.abs(c.z - p.z) > 0.5) grabbing = false;

  const maxV = grabbing ? 2.2 : 3.6;
  const accel = grounded ? 14 : 6;
  const vx = v.x + (input * maxV - v.x) * Math.min(1, accel * dt);
  let vy = v.y;
  if (hit("Space") && grounded && !grabbing) vy = 6.4;
  if (!keys.has("Space") && vy > 2) vy -= 40 * dt; // short hop on early release
  const vz = THREE.MathUtils.clamp((LZ[layer] - p.z) * 10, -6, 6);
  pBody.setLinvel({ x: vx, y: vy, z: vz }, true);

  if (hit("KeyW", "ArrowUp")) tryLayer(layer + 1);
  if (hit("KeyS", "ArrowDown")) tryLayer(layer - 1);

  if (grabbing) {
    const cv = W.crate.body.linvel();
    const tx = p.x + grabOff;
    W.crate.body.setLinvel({ x: (tx - c.x) * 12 + vx * 0.5, y: cv.y, z: 0 }, true);
    facing = Math.sign(grabOff);
  } else facing = 0;

  // landing detection for squash
  landed = 0;
  if (grounded && !wasGrounded && lastVy < -2) landed = -lastVy;
  wasGrounded = grounded;
  lastVy = v.y;
  pressed.clear();
}

// ---------- post: bokeh DOF + vignette/grain ----------
const composer = new EffectComposer(renderer);
composer.setPixelRatio(Math.min(devicePixelRatio, 2));
composer.addPass(new RenderPass(scene, camera));
const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 16 });
ao.blendIntensity = 0.85;
composer.addPass(ao);
const bokeh = new BokehPass(scene, camera, { focus: 9, aperture: 0.004, maxblur: 0.008 });
composer.addPass(bokeh);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, res: { value: new THREE.Vector2(innerWidth, innerHeight) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float t; uniform vec2 res; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 d = vUv - 0.5; d.x *= res.x/res.y;
      c *= mix(1.0, 0.62, smoothstep(0.35, 1.05, length(d)));      // lens vignette
      c = mix(c, c * vec3(1.04, 1.0, 0.93), 0.6);                    // warm print
      c += (h(vUv * res + fract(t) * 91.0) - 0.5) * 0.035;           // film grain
      gl_FragColor = vec4(c, 1.0);
    }`,
});
composer.addPass(grade);

// ---------- camera ----------
const camPos = new THREE.Vector3(-9, 2.2, 9);
const camLook = new THREE.Vector3(-9, 0.8, 0);
let wide = new URLSearchParams(location.search).has("wide");
const tmp = new THREE.Vector3();

function updateCamera(dt: number, t: number) {
  const p = pBody.translation();
  let target: THREE.Vector3, look: THREE.Vector3;
  if (wide) {
    target = new THREE.Vector3(0.9, 2.4, 23);
    look = new THREE.Vector3(0.9, 3.3, -0.5);
  } else {
    const lead = THREE.MathUtils.clamp(pBody.linvel().x * 0.25, -0.8, 0.8);
    target = new THREE.Vector3(p.x + lead, p.y + 1.25, 6.6 + LZ[layer] * 0.35);
    look = new THREE.Vector3(p.x + lead, p.y + 0.35, LZ[layer] * 0.6);
  }
  const k = Math.min(1, dt * 4);
  camPos.lerp(target, k);
  camLook.lerp(look, k);
  // handheld wobble
  const wob = (a: number, b: number, c: number) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.3) * 0.3 + Math.sin(t * c + 2.1) * 0.1;
  camera.position.set(camPos.x + wob(0.7, 1.9, 4.3) * 0.035, camPos.y + wob(0.9, 2.3, 5.1) * 0.03, camPos.z);
  camera.lookAt(camLook.x + wob(0.5, 1.4, 3.7) * 0.02, camLook.y + wob(0.6, 1.7, 3.1) * 0.02, camLook.z);
  camera.rotateZ(wob(0.4, 1.1, 2.9) * 0.004);

  // focus on the doll (view-space depth)
  tmp.set(p.x, p.y + 0.2, p.z).applyMatrix4(camera.matrixWorldInverse);
  const u = bokeh.uniforms as Record<string, THREE.IUniform>;
  u.focus.value += (-tmp.z - u.focus.value) * Math.min(1, dt * 6);
  u.aperture.value = wide ? 0.0012 : 0.007;
  u.maxblur.value = wide ? 0.004 : 0.009;
}

// ---------- loop ----------
const clock = new THREE.Clock();
let acc = 0;
let time = 0;
const FIX = 1 / 60;
const q = new THREE.Quaternion();

function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;
  acc += dt;
  while (acc >= FIX) {
    stepGame(FIX);
    world.step();
    acc -= FIX;
  }
  // sync
  for (const d of W.dyn) {
    const t = d.body.translation();
    const r = d.body.rotation();
    d.mesh.position.set(t.x, t.y, t.z);
    d.mesh.quaternion.copy(q.set(r.x, r.y, r.z, r.w));
  }
  const p = pBody.translation();
  doll.root.position.set(p.x, p.y - HALF - RAD, p.z);
  doll.update(dt, { speed: pBody.linvel().x, vy: pBody.linvel().y, grounded, facing, grabbing, landed });

  // bubbles
  W.tick(time);
  for (const b of W.bubbles) {
    if (b.taken) {
      if (b.mesh.visible) {
        b.t += dt;
        b.mesh.scale.setScalar(1 + b.t * 4);
        b.mesh.position.y += dt * 1.5;
        if (b.t > 0.22) b.mesh.visible = false;
      }
      continue;
    }
    if (b.mesh.position.distanceTo(tmp.set(p.x, p.y, p.z)) < (b.prize ? 0.8 : 0.6)) {
      b.taken = true;
      if (b.prize) prizeEl.textContent = "premio: stella di feltro!";
      else scoreEl.textContent = `bottoni ${++score}/${total}`;
    }
  }

  updateCamera(dt, time);
  (grade.uniforms.t as THREE.IUniform).value = time;
  composer.render(dt);
  requestAnimationFrame(frame);
}

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  (grade.uniforms.res.value as THREE.Vector2).set(innerWidth, innerHeight);
});
dispatchEvent(new Event("resize"));

// ---------- hooks for screenshots ----------
let ready = false;
THREE.DefaultLoadingManager.onLoad = () => { ready = true; };
(window as unknown as { mock: unknown }).mock = {
  get ready() { return ready; },
  place(x: number, l: number, y = 0.6) {
    layer = l;
    pBody.setTranslation({ x, y, z: LZ[l] }, true);
    pBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    camPos.set(x, y + 1.25, 6.6 + LZ[l] * 0.35); camLook.set(x, y + 0.35, LZ[l] * 0.6);
  },
  crate(x: number) { W.crate.body.setTranslation({ x, y: 0.45, z: LZ[1] }, true); W.crate.body.setLinvel({ x: 0, y: 0, z: 0 }, true); },
  key(code: string, isDown: boolean) { if (isDown) { if (!keys.has(code)) pressed.add(code); keys.add(code); } else keys.delete(code); },
  wide(on: boolean) { wide = on; },
  shot() { document.body.classList.add("shot"); },
  state() { const p = pBody.translation(), c = W.crate.body.translation(); return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), layer, grounded, grabbing, score, crateX: +c.x.toFixed(2) }; },
};

requestAnimationFrame(frame);
