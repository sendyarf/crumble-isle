// The renderer: one Three.js scene holding the chunk meshes, the sky of the void, the block
// highlight, the mining cracks, dust particles and the debris that tumbles off the rim.
import * as THREE from '../vendor/three.module.min.js';
import { CHUNK, WORLD, RULES, AIR } from './config.js';
import { BLOCKS, getAtlasCanvas, buildCrackCanvas, buildDustCanvas, buildChunkCanvas } from './blocks.js';
import { buildChunkGeometry } from './mesher.js';

const MAX_DEBRIS = 220;
const MAX_DUST = 900;

/** A soft gradient dome so the island hangs in a sky instead of a flat colour. */
function buildSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color('#2b4a7d').convertSRGBToLinear() },
      mid: { value: new THREE.Color('#9ec6e8').convertSRGBToLinear() },
      glow: { value: new THREE.Color('#ffcf9b').convertSRGBToLinear() },
      deep: { value: new THREE.Color('#0c1222').convertSRGBToLinear() },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 mid;
      uniform vec3 glow;
      uniform vec3 deep;
      varying vec3 vPos;
      void main() {
        float h = normalize(vPos).y;
        vec3 lower = mix(deep, glow, smoothstep(-0.45, 0.02, h));
        vec3 upper = mix(glow, mid, smoothstep(0.0, 0.22, h));
        vec3 color = mix(lower, upper, smoothstep(-0.06, 0.08, h));
        color = mix(color, top, smoothstep(0.16, 0.9, h));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), material);
  dome.frustumCulled = false;
  return dome;
}

/**
 * A far floor of cloud, drawn once into a canvas: seen from the rim it is what the fall ends in, and
 * it gives the void a bottom instead of an empty sky.
 */
function buildVoidFloor() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#141c2e';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i += 1) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 12 + Math.random() * 60;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    const light = Math.random() > 0.55;
    grad.addColorStop(0, light ? 'rgba(96,120,160,0.30)' : 'rgba(8,12,22,0.4)');
    grad.addColorStop(1, 'rgba(20,28,46,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  const material = new THREE.MeshBasicMaterial({ map: texture, fog: false, depthWrite: false });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500), material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(32, -46, 32);
  floor.frustumCulled = false;
  return floor;
}

/** Pooled dust: points with a soft sprite, tinted per particle. */
class DustField {
  constructor(scene) {
    this.count = MAX_DUST;
    this.positions = new Float32Array(MAX_DUST * 3);
    this.velocities = new Float32Array(MAX_DUST * 3);
    this.colors = new Float32Array(MAX_DUST * 3);
    this.life = new Float32Array(MAX_DUST);
    this.cursor = 0;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const sprite = new THREE.CanvasTexture(buildDustCanvas());
    sprite.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.PointsMaterial({
      size: 0.22,
      map: sprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      alphaTest: 0.02,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < MAX_DUST; i += 1) this.positions[i * 3 + 1] = -9999;
  }

  emit(x, y, z, color, count, spread, upward) {
    const tint = new THREE.Color(color);
    for (let i = 0; i < count; i += 1) {
      const k = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_DUST;
      const p = k * 3;
      this.positions[p] = x + (Math.random() - 0.5) * spread;
      this.positions[p + 1] = y + (Math.random() - 0.5) * spread;
      this.positions[p + 2] = z + (Math.random() - 0.5) * spread;
      this.velocities[p] = (Math.random() - 0.5) * 3.2;
      this.velocities[p + 1] = Math.random() * upward + 1.2;
      this.velocities[p + 2] = (Math.random() - 0.5) * 3.2;
      const j = 0.82 + Math.random() * 0.36;
      this.colors[p] = tint.r * j;
      this.colors[p + 1] = tint.g * j;
      this.colors[p + 2] = tint.b * j;
      this.life[k] = 0.6 + Math.random() * 0.5;
    }
  }

  update(dt) {
    for (let k = 0; k < MAX_DUST; k += 1) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt;
      const p = k * 3;
      if (this.life[k] <= 0) {
        this.positions[p + 1] = -9999;
        continue;
      }
      this.velocities[p + 1] -= 9 * dt;
      this.positions[p] += this.velocities[p] * dt;
      this.positions[p + 1] += this.velocities[p + 1] * dt;
      this.positions[p + 2] += this.velocities[p + 2] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

/** The renderer for one island: it owns the scene, the chunk meshes and every effect. */
export class IslandRenderer {
  constructor(canvas, world) {
    this.world = world;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x0c1222, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(new THREE.Color('#a8c6e2').convertSRGBToLinear().getHex(), 70, 230);
    this.camera = new THREE.PerspectiveCamera(74, 16 / 9, 0.06, 900);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(buildSky());
    this.scene.add(buildVoidFloor());

    const atlas = new THREE.CanvasTexture(getAtlasCanvas());
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.magFilter = THREE.NearestFilter;
    atlas.minFilter = THREE.NearestFilter;
    atlas.generateMipmaps = false;
    this.atlas = atlas;
    this.blockMaterial = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, fog: true });

    this.chunkMeshes = new Map();
    this.highlight = this.buildHighlight();
    this.crack = this.buildCrack();
    this.holds = new THREE.Group();
    this.scene.add(this.holds);
    this.holdKey = '';
    this.dust = new DustField(this.scene);
    this.debris = this.buildDebris();
    this.initializeCrackUv();
    this.debrisState = [];
    this.debrisNext = 0;
    this.gemMarks = new THREE.Group();
    this.scene.add(this.gemMarks);
    this.gemSpriteTexture = new THREE.CanvasTexture(buildDustCanvas());
    this.gemSpriteTexture.colorSpace = THREE.SRGBColorSpace;
    this.tool = this.buildTool();
    this.toolSwing = 0;
    this.toolBob = 0;
    this.shakeAmount = 0;
    this.shakeTime = 0;
    this.resize();
  }

  /** The pick in the player's right hand: two blocks, one wood, one stone, swung while mining. */
  buildTool() {
    const group = new THREE.Group();
    const wood = new THREE.MeshBasicMaterial({ color: new THREE.Color('#6b4829').convertSRGBToLinear() });
    const stone = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9aa2ac').convertSRGBToLinear() });
    const stoneDark = new THREE.MeshBasicMaterial({ color: new THREE.Color('#6f767f').convertSRGBToLinear() });
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.5, 0.045), wood);
    handle.position.set(0, -0.08, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.055), stone);
    head.position.set(0.01, 0.17, 0);
    head.rotation.z = 0.12;
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.115, 0.055), stoneDark);
    tip.position.set(0.13, 0.115, 0);
    tip.rotation.z = -0.55;
    group.add(handle, head, tip);
    group.scale.setScalar(0.78);
    group.position.set(0.45, -0.36, -0.82);
    group.rotation.set(0.16, -0.5, 0.34);
    // The camera has to be in the scene for the tool it carries to be drawn.
    this.camera.add(group);
    this.scene.add(this.camera);
    return group;
  }

  /**
   * Mark every emberglass still in the stone with a soft teal glow, so a miner with a pick in hand
   * can feel one through a few blocks and dig toward it instead of guessing.
   */
  setGemMarks(gems) {
    for (const child of this.gemMarks.children.slice()) {
      this.gemMarks.remove(child);
      child.material.dispose();
    }
    for (const gem of gems) {
      const material = new THREE.SpriteMaterial({
        map: this.gemSpriteTexture,
        color: new THREE.Color('#4fe6d8').convertSRGBToLinear(),
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
        fog: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(gem.x + 0.5, gem.y + 0.5, gem.z + 0.5);
      sprite.scale.setScalar(1.6);
      sprite.visible = false;
      this.gemMarks.add(sprite);
    }
  }

  /** Show the glows only near the player, brighter the closer the stone is. */
  updateGemMarks(position) {
    for (const sprite of this.gemMarks.children) {
      const distance = sprite.position.distanceTo(position);
      const near = distance < 16;
      sprite.visible = near;
      if (near) sprite.material.opacity = Math.min(0.75, (1 - distance / 16) * 1.1);
    }
  }

  /** The pick is only drawn from the player's own eyes, not for the wide scenes. */
  setToolVisible(visible) {
    this.tool.visible = visible;
  }

  /** Kick the pick through a swing: called on every mining tick and when a block gives way. */
  swingTool() {
    this.toolSwing = 0.32;
  }

  buildHighlight() {
    const geometry = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: 0x0b1018, transparent: true, opacity: 0.45, depthTest: true }));
    edges.visible = false;
    this.scene.add(edges);
    return edges;
  }

  buildCrack() {
    const texture = new THREE.CanvasTexture(buildCrackCanvas());
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.006, 1.006, 1.006), material);
    mesh.visible = false;
    this.scene.add(mesh);
    this.crackStage = -1;
    return mesh;
  }

  buildDebris() {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const texture = new THREE.CanvasTexture(buildChunkCanvas());
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    const material = new THREE.MeshBasicMaterial({ map: texture, fog: true });
    const mesh = new THREE.InstancedMesh(geometry, material, MAX_DEBRIS);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = MAX_DEBRIS;
    this.scene.add(mesh);
    const dummy = new THREE.Object3D();
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < MAX_DEBRIS; i += 1) {
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, new THREE.Color('#888888'));
    }
    this.debrisDummy = dummy;
    return mesh;
  }

  resize() {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.viewWidth = width;
    this.viewHeight = height;
  }

  /**
   * Rebuild the meshes of the chunks that changed. A few at a time: the collapse dirties chunks all
   * over the rim, and rebuilding every one in a single frame would be a visible hitch.
   */
  syncChunks(force = false, budget = 3) {
    const cols = Math.ceil(WORLD.sx / CHUNK);
    const rows = Math.ceil(WORLD.sz / CHUNK);
    if (force) {
      for (let cz = 0; cz < rows; cz += 1) for (let cx = 0; cx < cols; cx += 1) this.world.dirty.add(`${cx},${cz}`);
      budget = Infinity;
    }
    if (this.world.dirty.size === 0) return;
    let done = 0;
    for (const key of Array.from(this.world.dirty)) {
      if (done >= budget) break;
      done += 1;
      this.world.dirty.delete(key);
      const [cx, cz] = key.split(',').map(Number);
      const old = this.chunkMeshes.get(key);
      if (old) {
        this.scene.remove(old);
        old.geometry.dispose();
        this.chunkMeshes.delete(key);
      }
      const geometry = buildChunkGeometry(this.world, cx, cz);
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, this.blockMaterial);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      this.chunkMeshes.set(key, mesh);
    }
    this.refreshHolds();
  }

  /** The faint bubbles that show what each keystone holds together. */
  refreshHolds() {
    const key = this.world.anchors.map((a) => `${a.x},${a.y},${a.z}`).join('|');
    if (key === this.holdKey) return;
    this.holdKey = key;
    for (const child of this.holds.children.slice()) {
      this.holds.remove(child);
      child.geometry.dispose();
      child.material.dispose();
    }
    for (const a of this.world.anchors) {
      const geometry = new THREE.SphereGeometry(RULES.anchorRadius, 16, 10);
      const material = new THREE.MeshBasicMaterial({ color: 0x59f0d0, wireframe: true, transparent: true, opacity: 0.055, depthWrite: false });
      const bubble = new THREE.Mesh(geometry, material);
      bubble.position.set(a.x + 0.5, a.y + 0.5, a.z + 0.5);
      this.holds.add(bubble);
    }
  }

  /** Show the outline of the block under the crosshair, or hide it. */
  setHighlight(hit) {
    if (!hit) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  }

  /** Show crack stage 1 to 4 on the block being mined. */
  setCrack(hit, progress) {
    if (!hit || progress <= 0.01) {
      this.crack.visible = false;
      return;
    }
    const stage = Math.min(3, Math.floor(progress * 4));
    this.crack.visible = true;
    this.crack.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    if (stage !== this.crackStage) {
      this.crackStage = stage;
      const frame = stage + 1;
      const uv = this.crack.geometry.attributes.uv;
      const w = 1 / 5;
      const u0 = frame * w + 0.002;
      const u1 = (frame + 1) * w - 0.002;
      for (let i = 0; i < uv.count; i += 1) {
        const base = this.crackBaseUv[i];
        uv.setXY(i, base[0] === 0 ? u0 : u1, base[1]);
      }
      uv.needsUpdate = true;
    }
  }

  initializeCrackUv() {
    const uv = this.crack.geometry.attributes.uv;
    this.crackBaseUv = [];
    for (let i = 0; i < uv.count; i += 1) this.crackBaseUv.push([uv.getX(i) > 0.5 ? 1 : 0, uv.getY(i)]);
  }

  burst(x, y, z, blockId, count = 14) {
    const block = BLOCKS[blockId] || BLOCKS[3];
    this.dust.emit(x, y, z, block.dust, count, 0.55, 3.4);
  }

  /** Send a block tumbling into the void, spun and drifting as it goes. */
  dropDebris(x, y, z, blockId, drift = 0) {
    const slot = this.debrisNext;
    this.debrisNext = (this.debrisNext + 1) % MAX_DEBRIS;
    this.debrisState[slot] = {
      x: x + (Math.random() - 0.5) * 0.2,
      y: y + (Math.random() - 0.5) * 0.2,
      z: z + (Math.random() - 0.5) * 0.2,
      vx: (Math.random() - 0.5) * 1.4 + drift,
      vy: -0.4 - Math.random() * 0.4,
      vz: (Math.random() - 0.5) * 1.4,
      rx: Math.random() * 6,
      ry: Math.random() * 6,
      rz: Math.random() * 6,
      spin: (Math.random() - 0.5) * 5,
      scale: 0.72 + Math.random() * 0.22,
      life: 6,
      slot,
    };
    const color = new THREE.Color(BLOCKS[blockId] ? BLOCKS[blockId].color : '#888888');
    this.debris.setColorAt(slot, color);
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
  }

  updateDebris(dt) {
    const dummy = this.debrisDummy;
    for (const d of this.debrisState) {
      if (!d) continue;
      d.life -= dt;
      d.vy -= 22 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.rx += d.spin * dt;
      d.ry += d.spin * 0.7 * dt;
      const alive = d.life > 0 && d.y > -40;
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(d.rx, d.ry, d.rz);
      dummy.scale.setScalar(alive ? d.scale : 0);
      dummy.updateMatrix();
      this.debris.setMatrixAt(d.slot, dummy.matrix);
    }
    this.debris.instanceMatrix.needsUpdate = true;
  }

  shake(amount) {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  /** Draw one frame. `cameraRig` is {x, y, z, yaw, pitch} in blocks and radians. */
  /** Only the holds near the player are drawn: a bubble across the whole island would be noise. */
  updateHoldVisibility(position) {
    for (const bubble of this.holds.children) {
      bubble.visible = bubble.position.distanceTo(position) < 26;
    }
  }

  render(dt, cameraRig) {
    const cam = this.camera;
    this.updateHoldVisibility(cam.position);
    this.updateGemMarks(cam.position);
    if (this.toolSwing > 0) {
      this.toolSwing = Math.max(0, this.toolSwing - dt);
      const t = 1 - this.toolSwing / 0.32;
      const arc = Math.sin(t * Math.PI);
      this.tool.rotation.x = 0.16 - arc * 0.8;
      this.tool.position.z = -0.82 - arc * 0.08;
      this.tool.position.y = -0.36 - arc * 0.05;
    } else {
      this.tool.rotation.x += (0.16 - this.tool.rotation.x) * Math.min(1, dt * 12);
      this.tool.position.z += (-0.82 - this.tool.position.z) * Math.min(1, dt * 12);
      this.tool.position.y += (-0.36 - this.tool.position.y) * Math.min(1, dt * 12);
    }
    // A little sway with the walk.
    this.toolBob += dt * (Math.abs(cameraRig.speed || 0) * 0.6 + 0.4);
    this.tool.position.x = 0.45 + Math.sin(this.toolBob) * 0.01;
    this.tool.position.y += Math.cos(this.toolBob * 1.7) * 0.005;
    cam.position.set(cameraRig.x, cameraRig.y, cameraRig.z);
    cam.rotation.set(cameraRig.pitch, cameraRig.yaw, 0);
    if (this.shakeAmount > 0.001) {
      this.shakeTime += dt;
      const s = this.shakeAmount;
      cam.position.x += Math.sin(this.shakeTime * 61) * s * 0.16;
      cam.position.y += Math.sin(this.shakeTime * 47) * s * 0.12;
      cam.rotation.z = Math.sin(this.shakeTime * 53) * s * 0.02;
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.4);
    } else {
      cam.rotation.z = 0;
    }
    this.dust.update(dt);
    this.updateDebris(dt);
    this.renderer.render(this.scene, cam);
  }

  /** A still frame for a screenshot: the pools are not advanced. */
  renderStill(cameraRig) {
    this.camera.position.set(cameraRig.x, cameraRig.y, cameraRig.z);
    this.camera.rotation.set(cameraRig.pitch, cameraRig.yaw, 0);
    this.renderer.render(this.scene, this.camera);
  }
}

export { AIR };
