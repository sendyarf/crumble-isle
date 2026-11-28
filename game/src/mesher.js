// The mesher: turns a chunk of blocks into one buffer geometry with only the faces you can see,
// textured from the atlas and shaded per face with a little ambient occlusion in the corners.
// Hidden faces between two solid blocks are never emitted, and a chunk is merged into a single mesh.
import * as THREE from '../vendor/three.module.min.js';
import { AIR, CHUNK, ATLAS, WORLD } from './config.js';
import { BLOCKS } from './blocks.js';
import { hash3, clamp } from './noise.js';

/** Face brightness: sky above is full, the underside falls away into shadow. */
const FACE_SHADE = { top: 1.0, bottom: 0.52, px: 0.88, nx: 0.8, pz: 0.93, nz: 0.84 };
const AO_LEVEL = [0.55, 0.72, 0.87, 1.0];

/**
 * The six faces of a block: its normal, its four corners in counter-clockwise order seen from
 * outside, the texture coordinate of each corner, and which way the light falls on it.
 */
const FACES = [
  { name: 'px', dir: [1, 0, 0], shade: FACE_SHADE.px, kind: 'side', corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], uvs: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { name: 'nx', dir: [-1, 0, 0], shade: FACE_SHADE.nx, kind: 'side', corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], uvs: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { name: 'py', dir: [0, 1, 0], shade: FACE_SHADE.top, kind: 'top', corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], uvs: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { name: 'ny', dir: [0, -1, 0], shade: FACE_SHADE.bottom, kind: 'bottom', corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { name: 'pz', dir: [0, 0, 1], shade: FACE_SHADE.pz, kind: 'side', corners: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], uvs: [[0, 0], [0, 1], [1, 1], [1, 0]] },
  { name: 'nz', dir: [0, 0, -1], shade: FACE_SHADE.nz, kind: 'side', corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], uvs: [[0, 0], [0, 1], [1, 1], [1, 0]] },
];

/** Where a tile sits in the atlas, in texture coordinates. */
function tileUv(tile, u, v) {
  const col = tile % ATLAS.cols;
  const row = Math.floor(tile / ATLAS.cols);
  return [(col + u) / ATLAS.cols, (ATLAS.rows - row - 1 + v) / ATLAS.rows];
}

/**
 * Build the geometry for the chunk at grid (`cx`, `cz`). Returns null when the chunk is empty, and
 * positions are in world space so the mesh itself sits at the origin.
 */
export function buildChunkGeometry(world, cx, cz) {
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const x1 = Math.min(x0 + CHUNK, WORLD.sx);
  const z1 = Math.min(z0 + CHUNK, WORLD.sz);

  for (let y = 0; y < WORLD.sy; y += 1) {
    for (let z = z0; z < z1; z += 1) {
      for (let x = x0; x < x1; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        // The underside of the island falls into shadow, and a little per-block tint keeps large
        // faces from looking printed.
        const depthShade = 1 - clamp((24 - y) / 70, 0, 0.26);
        const tint = 1 + (hash3(x, y, z) - 0.5) * 0.09;
        const bodyShade = depthShade * tint;
        for (const face of FACES) {
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];
          if (world.solid(nx, ny, nz)) continue;
          const tile = block[face.kind];
          const base = positions.length / 3;
          // Two tangents for the corner occlusion lookup: the axes the face does not use.
          const nAxis = face.dir[0] !== 0 ? 0 : face.dir[1] !== 0 ? 1 : 2;
          const [ta, tb] = nAxis === 0 ? [1, 2] : nAxis === 1 ? [0, 2] : [0, 1];
          const ao = [3, 3, 3, 3];
          for (let c = 0; c < 4; c += 1) {
            const corner = face.corners[c];
            const [u, v] = face.uvs[c];
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            const [uTex, vTex] = tileUv(tile, u, v);
            uvs.push(uTex, vTex);
            const sa = corner[ta] * 2 - 1;
            const sb = corner[tb] * 2 - 1;
            const na = [0, 0, 0];
            const nb = [0, 0, 0];
            na[ta] = sa;
            nb[tb] = sb;
            const sideA = world.solid(nx + na[0], ny + na[1], nz + na[2]) ? 1 : 0;
            const sideB = world.solid(nx + nb[0], ny + nb[1], nz + nb[2]) ? 1 : 0;
            const deep = world.solid(nx + na[0] + nb[0], ny + na[1] + nb[1], nz + na[2] + nb[2]) ? 1 : 0;
            ao[c] = sideA && sideB ? 0 : 3 - (sideA + sideB + deep);
            const light = face.shade * AO_LEVEL[ao[c]] * bodyShade;
            colors.push(light, light, light);
          }
          // Pick the quad diagonal that keeps the occlusion gradient smooth.
          if (ao[0] + ao[2] > ao[1] + ao[3]) {
            indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
          } else {
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }
  }

  if (indices.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
