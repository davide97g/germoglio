import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  DepthOfFieldEffect,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  NoiseEffect,
  BlendFunction,
  Effect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";
import { setAniso, setFuzz, soft } from "./materials";

export type Quality = "high" | "low";

/** Warm print grade: lifted blacks, warm highlights, a touch of desaturation in the shadows. */
class GradeEffect extends Effect {
  constructor() {
    super(
      "Grade",
      `uniform float warm;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l), c, mix(0.86, 1.04, smoothstep(0.05, 0.6, l)));
        c = c * vec3(1.0 + 0.05 * warm, 1.0 + 0.01 * warm, 1.0 - 0.07 * warm) + vec3(0.018, 0.014, 0.01);
        outputColor = vec4(c, inputColor.a);
      }`,
      { uniforms: new Map([["warm", new THREE.Uniform(1)]]) },
    );
  }
}

export class Gfx {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.2, 70);
  composer!: EffectComposer;
  dof!: DepthOfFieldEffect;
  ao: InstanceType<typeof N8AOPostPass> | null = null;
  grade = new GradeEffect();
  key: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  rim: THREE.DirectionalLight;
  lamp: THREE.SpotLight;
  focus = new THREE.Vector3();
  quality: Quality;
  motes: THREE.Points;
  private moteBase: Float32Array;

  constructor(quality: Quality) {
    this.quality = quality;
    setFuzz(true);
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: true, stencil: false, depth: true });
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = quality === "high" ? THREE.VSMShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.prepend(this.renderer.domElement);
    setAniso(this.renderer.capabilities.getMaxAnisotropy());

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    this.scene.background = new THREE.Color(0x3a2c20);

    // warm key light (late afternoon window), cool sky fill, warm rim, desk lamp with real falloff
    this.key = new THREE.DirectionalLight(0xffd6a0, 3.6);
    this.key.castShadow = true;
    this.setShadowRes();
    const sc = this.key.shadow.camera;
    sc.left = -11;
    sc.right = 11;
    sc.top = 8;
    sc.bottom = -6;
    sc.near = 1;
    sc.far = 45;
    this.key.shadow.radius = 5;
    this.key.shadow.blurSamples = 16;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.025;
    this.scene.add(this.key, this.key.target);
    this.hemi = new THREE.HemisphereLight(0xb9d3f0, 0x7a5232, 0.42);
    this.rim = new THREE.DirectionalLight(0xffb27a, 1.0);
    this.rim.position.set(9, 5, -6);
    this.lamp = new THREE.SpotLight(0xffc27a, 60, 26, 0.75, 0.9, 2);
    this.scene.add(this.hemi, this.rim, this.lamp, this.lamp.target);

    // dust motes drifting in the light
    const N = 260;
    this.moteBase = new Float32Array(N * 3);
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.moteBase[i * 3] = (Math.random() - 0.5) * 16;
      this.moteBase[i * 3 + 1] = Math.random() * 7;
      this.moteBase[i * 3 + 2] = -2.5 + Math.random() * 8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(
      g,
      new THREE.PointsMaterial({ size: 0.05, map: soft(), color: 0xfff1d6, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }),
    );
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);

    this.buildComposer();
    addEventListener("resize", () => this.resize());
    this.resize();
  }

  pixelRatio() {
    // low quality still renders above 1x on retina phones, or everything looks smeared
    return this.quality === "high" ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, devicePixelRatio >= 2 ? 1.4 : 1);
  }
  private setShadowRes() {
    const s = this.quality === "high" ? 2048 : 1024;
    this.key.shadow.mapSize.set(s, s);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null as unknown as THREE.WebGLRenderTarget;
  }

  buildComposer() {
    this.composer?.dispose();
    const hq = this.quality === "high";
    this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (hq) {
      this.ao = new N8AOPostPass(this.scene, this.camera, innerWidth, innerHeight);
      const c = this.ao.configuration;
      c.aoRadius = 0.6;
      c.distanceFalloff = 0.6;
      c.intensity = 2.6;
      c.color = new THREE.Color(0x1a0f08);
      c.halfRes = true;
      c.gammaCorrection = false;
      this.ao.setQualityMode("Low");
      this.composer.addPass(this.ao);
    } else this.ao = null;
    this.dof = new DepthOfFieldEffect(this.camera, { worldFocusDistance: 7, worldFocusRange: hq ? 1.5 : 2.6, bokehScale: hq ? 12 : 4, resolutionScale: hq ? 0.5 : 0.35 });
    this.dof.target = this.focus;
    this.composer.addPass(new EffectPass(this.camera, this.dof));
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    const vig = new VignetteEffect({ offset: 0.28, darkness: 0.5 });
    const noise = new NoiseEffect({ premultiply: true, blendFunction: BlendFunction.SCREEN });
    noise.blendMode.opacity.value = 0.035;
    this.composer.addPass(new EffectPass(this.camera, tone, this.grade, vig, noise));
    this.composer.addPass(new EffectPass(this.camera, new SMAAEffect({ preset: hq ? SMAAPreset.HIGH : SMAAPreset.MEDIUM })));
  }

  setQuality(q: Quality) {
    if (q === this.quality) return;
    this.quality = q;
    this.renderer.shadowMap.type = q === "high" ? THREE.VSMShadowMap : THREE.PCFSoftShadowMap;
    this.setShadowRes();
    this.renderer.setPixelRatio(this.pixelRatio());
    this.motes.visible = q === "high";
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) m.needsUpdate = true;
    });
    this.buildComposer();
    this.resize();
  }

  resize() {
    const w = innerWidth,
      h = innerHeight;
    this.camera.aspect = w / h;
    // keep the horizontal framing on tall screens (phones in portrait would crop too much)
    this.camera.fov = w / h < 1.2 ? 30 * Math.min(1.6, 1.2 / (w / h)) : 30;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  /** Aim the key light's shadow box at the area around `p`. */
  follow(p: THREE.Vector3) {
    this.key.position.set(p.x - 7, 11, 8);
    this.key.target.position.set(p.x + 0.5, 0, -1);
    const pos = this.motes.geometry.attributes.position.array as Float32Array;
    const t = performance.now() / 1000;
    for (let i = 0; i < pos.length / 3; i++) {
      const bx = this.moteBase[i * 3],
        by = this.moteBase[i * 3 + 1],
        bz = this.moteBase[i * 3 + 2];
      let x = bx + Math.sin(t * 0.13 + i) * 0.4 + t * 0.05;
      x = ((((x - p.x + 8) % 16) + 16) % 16) - 8 + p.x;
      pos[i * 3] = x;
      pos[i * 3 + 1] = by + Math.sin(t * 0.21 + i * 1.7) * 0.3 + p.y * 0.5;
      pos[i * 3 + 2] = bz + Math.cos(t * 0.17 + i) * 0.2;
    }
    this.motes.geometry.attributes.position.needsUpdate = true;
  }

  render(dt: number) {
    this.composer.render(dt);
  }
}
