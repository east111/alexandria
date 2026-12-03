// Regenerates ui/models/anatomy-data.js from BodyParts3D 4.0 (DBCLS, CC BY 4.0).
//
//   curl -LO https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip
//   curl -LO https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_element_parts.txt
//   curl -LO https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/partof_element_parts.txt
//   npm ci && npm run anatomy -- <directory holding those three files>
//
// Each part below is a set of BodyParts3D element meshes, merged, simplified
// to a triangle budget, shaded with baked ambient occlusion and written as one
// named node of a meshopt-compressed GLB. Part ids here are the ids
// ui/models/anatomy.js describes.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  KHRMaterialsClearcoat,
  KHRMeshQuantization,
} from '@gltf-transform/extensions'
import { meshopt, quantize } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'

const ZIP = 'isa_BP3D_4.0_obj_99.zip'
const ZIP_SHA256 =
  'ac7d9ab0b3d75b4c75445f0f39e3782f309bbb321d2191f449773107ae504793'

// How each kind of tissue catches the light: [roughness, clearcoat].
const LOOK = {
  organ: [0.42, 0.55],
  vessel: [0.3, 0.7],
  airway: [0.5, 0.3],
  bone: [0.68, 0.08],
  skin: [0.3, 0.8],
  shell: [0.25, 0.9],
}
// [id, triangle budget, look, colour, ...sources]. A source is 'tree:FMA id';
// '&' in front keeps only elements that are also in that concept. Earlier
// parts claim their elements first, so order resolves overlaps.
const BONE = '&isa:FMA5018'
const IVORY = 0xe9dfc8
const PARTS = [
  ['trachea', 5000, 'airway', 0xe8cdb6, 'partof:FMA7394'],
  ['bronchi', 30000, 'airway', 0xdcc3a8, 'partof:FMA7393'],
  ['pulmonary-vessels', 30000, 'vessel', 0xb8455c, 'partof:FMA7309', 'partof:FMA7310'],
  ['diaphragm', 12000, 'organ', 0xa8483f, 'partof:FMA13295'],
  ['nose', 8000, 'airway', 0xe2bd9c, 'partof:FMA46472'],
  ['larynx', 24000, 'organ', 0xcf9079, 'isa:FMA46562', 'isa:FMA9615'],
  ['pharynx', 24000, 'organ', 0xb9695c, 'isa:FMA46619'],
  ['aorta', 10200, 'vessel', 0xd42a2a, 'partof:FMA3734'],
  ['vena-cava-superior', 2000, 'vessel', 0x3558c8, 'partof:FMA4720'],
  ['vena-cava-inferior', 3100, 'vessel', 0x3558c8, 'partof:FMA10951'],
  ['pulmonary-trunk', 2000, 'vessel', 0x5a6fd6, 'partof:FMA8612'],
  ['heart', 45000, 'organ', 0xb5302a, 'partof:FMA7088'],
  ['esophagus', 2000, 'organ', 0xd49880, 'partof:FMA7131'],
  ['stomach', 2000, 'organ', 0xdb9a72, 'partof:FMA7148'],
  ['gallbladder', 2400, 'organ', 0x4f9a4c, 'partof:FMA7202'],
  ['liver', 45000, 'organ', 0x8a3f2e, 'partof:FMA7197'],
  ['pancreas', 12000, 'organ', 0xe6bf55, 'partof:FMA7198'],
  ['rectum', 2200, 'organ', 0xb37562, 'partof:FMA14544'],
  ['small-intestine', 16100, 'organ', 0xe29f8c, 'partof:FMA7200'],
  ['large-intestine', 36000, 'organ', 0xbd8062, 'partof:FMA7201'],
  ['kidney-right', 2400, 'organ', 0x97392f, 'partof:FMA7204'],
  ['kidney-left', 3000, 'organ', 0x97392f, 'partof:FMA7205'],
  ['ureters', 4000, 'organ', 0xe3c873, 'partof:FMA15571', 'partof:FMA15572'],
  ['bladder', 300, 'organ', 0xe6c964, 'partof:FMA15900'],
  ['adrenal-glands', 6300, 'organ', 0xe39a1f, 'partof:FMA15629', 'partof:FMA15630'],
  ['spleen', 1400, 'organ', 0x74325a, 'isa:FMA7196'],
  ['thymus', 2100, 'organ', 0xe0a9bb, 'partof:FMA9607'],
  ['cerebellum', 24000, 'organ', 0xd392a4, 'partof:FMA67944'],
  ['brainstem', 16000, 'organ', 0xcbaa8c, 'partof:FMA79876'],
  ['spinal-cord', 800, 'organ', 0xe8d49a, 'partof:FMA7647'],
  ['cerebrum', 80000, 'organ', 0xe3a6b3, 'partof:FMA50801'],
  ['skull', 70000, 'bone', IVORY, 'partof:FMA46565'],
  ['spine', 60000, 'bone', IVORY, 'partof:FMA13478'],
  ['pelvis', 4800, 'bone', IVORY, 'partof:FMA16580'],
  ['rib-cage', 60000, 'bone', IVORY, 'partof:FMA7480'],
  [
    'shoulder-girdle',
    24000,
    'bone',
    IVORY,
    'partof:FMA13322',
    'partof:FMA13323',
    'partof:FMA13395',
    'partof:FMA13396',
  ],
  ['arm-right', 15100, 'bone', IVORY, 'partof:FMA24880', BONE],
  ['arm-left', 15600, 'bone', IVORY, 'partof:FMA24881', BONE],
  ['leg-right', 21200, 'bone', IVORY, 'partof:FMA24882', BONE],
  ['leg-left', 21800, 'bone', IVORY, 'partof:FMA24883', BONE],
  ['skin', 48000, 'skin', 0xd6b094, 'partof:FMA7163'],
]
// BodyParts3D 4.0 models each lung as its bronchial, arterial and venous
// trees, with no outer surface. These parts are a smooth shell computed around
// those trees and drawn translucent, so the trees stay visible inside.
const SHELLS = [
  ['lung-right', 16000, 'shell', 0xe89a9a, 'partof:FMA7309'],
  ['lung-left', 16000, 'shell', 0xe89a9a, 'partof:FMA7310'],
]
// [cell size in metres, blur reach in cells, iso level] for the lung shells,
// and for parts whose many abutting segments are fused into one surface.
const WRAP = [0.004, 3, 0.012]
const FUSE = [0.0025, 1, 0.1]
const FUSED = new Set(['liver'])
// Source meshes this coarse are subdivided and relaxed so they read as soft tissue.
const COARSE = 3200
const AO_REACH = 0.03
const AO_RAYS = 24

const source = process.argv[2]
if (!source) throw Error('Pass the directory that holds ' + ZIP)
const zip = join(source, ZIP)
if (
  createHash('sha256')
    .update(await readFile(zip))
    .digest('hex') !== ZIP_SHA256
)
  throw Error('Unexpected ' + ZIP + '; review the new release before repinning')

const trees = {}
for (const tree of ['isa', 'partof']) {
  trees[tree] = new Map()
  const rows = (await readFile(join(source, tree + '_element_parts.txt'), 'utf8'))
    .split('\n')
    .slice(1)
  for (const row of rows) {
    const [concept, , element] = row.trim().split('\t')
    if (!element) continue
    if (!trees[tree].has(concept)) trees[tree].set(concept, new Set())
    trees[tree].get(concept).add(element)
  }
}
const elements = (ref) => {
  const [tree, concept] = ref.split(':')
  const found = trees[tree].get(concept)
  if (!found) throw Error('No elements for ' + ref)
  return found
}

const claimed = new Set()
const plan = PARTS.map(([id, budget, look, colour, ...sources]) => {
  const files = new Set()
  for (const s of sources) if (s[0] !== '&') elements(s).forEach((e) => files.add(e))
  for (const s of sources) {
    if (s[0] !== '&') continue
    const keep = elements(s.slice(1))
    for (const e of files) if (!keep.has(e)) files.delete(e)
  }
  for (const e of files) claimed.has(e) ? files.delete(e) : claimed.add(e)
  if (!files.size) throw Error('Nothing left for ' + id)
  return { id, budget, look, colour, files: [...files].sort() }
})
for (const [id, budget, look, colour, ref] of SHELLS)
  plan.push({ id, budget, look, colour, files: [...elements(ref)].sort() })

/** Read element meshes into one indexed triangle list, in glTF axes and metres. */
async function read(dir, files) {
  const position = [],
    normal = [],
    index = []
  for (const file of files) {
    const base = position.length / 3
    for (const line of (await readFile(join(dir, file + '.obj'), 'utf8')).split('\n')) {
      const kind = line.slice(0, 2)
      if (kind !== 'v ' && kind !== 'vn' && kind !== 'f ') continue
      const fields = line.slice(2).trim().split(/\s+/)
      if (kind === 'f ') {
        const face = fields.map((v) => parseInt(v, 10) - 1 + base)
        for (let i = 2; i < face.length; i++) index.push(face[0], face[i - 1], face[i])
        continue
      }
      const [x, y, z] = fields.map(Number)
      // BodyParts3D is millimetres, Z up, facing −Y. glTF is metres, Y up, facing +Z.
      if (kind === 'v ') position.push(x / 1000, z / 1000, -y / 1000)
      else normal.push(x, z, -y)
    }
  }
  return {
    position: new Float32Array(position),
    // The files give one normal per vertex, in vertex order.
    normal: normal.length === position.length ? new Float32Array(normal) : null,
    index: new Uint32Array(index),
  }
}

function normals({ position, index }) {
  const normal = new Float32Array(position.length)
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
    const u = [0, 1, 2].map((k) => position[b + k] - position[a + k])
    const v = [0, 1, 2].map((k) => position[c + k] - position[a + k])
    const n = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ]
    for (const at of [a, b, c]) for (let k = 0; k < 3; k++) normal[at + k] += n[k]
  }
  for (let i = 0; i < normal.length; i += 3) {
    const length = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1
    for (let k = 0; k < 3; k++) normal[i + k] /= length
  }
  return normal
}

/** Drop vertices no triangle uses. */
function compact({ position, normal, index }) {
  const remap = new Map()
  const p = [],
    n = []
  const out = new Uint32Array(index.length)
  index.forEach((v, i) => {
    if (!remap.has(v)) {
      remap.set(v, p.length / 3)
      for (let k = 0; k < 3; k++) {
        p.push(position[v * 3 + k])
        if (normal) n.push(normal[v * 3 + k])
      }
    }
    out[i] = remap.get(v)
  })
  return {
    position: new Float32Array(p),
    normal: normal && new Float32Array(n),
    index: out,
  }
}

/** Merge vertices that share a position, so the surface is one connected sheet. */
function weld({ position, index }) {
  const seen = new Map()
  const p = []
  const map = new Uint32Array(position.length / 3)
  for (let v = 0; v < map.length; v++) {
    const key = [0, 1, 2].map((k) => Math.round(position[v * 3 + k] * 1e5)).join()
    if (!seen.has(key)) {
      seen.set(key, p.length / 3)
      p.push(position[v * 3], position[v * 3 + 1], position[v * 3 + 2])
    }
    map[v] = seen.get(key)
  }
  const out = []
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [map[index[i]], map[index[i + 1]], map[index[i + 2]]]
    if (a !== b && b !== c && a !== c) out.push(a, b, c)
  }
  return { position: new Float32Array(p), normal: null, index: new Uint32Array(out) }
}

/** Split every triangle in four. */
function subdivide({ position, index }) {
  const p = [...position]
  const mids = new Map()
  const mid = (a, b) => {
    const key = a < b ? a + ':' + b : b + ':' + a
    if (!mids.has(key)) {
      mids.set(key, p.length / 3)
      for (let k = 0; k < 3; k++) p.push((position[a * 3 + k] + position[b * 3 + k]) / 2)
    }
    return mids.get(key)
  }
  const out = []
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]]
    const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)]
    out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
  }
  return { position: new Float32Array(p), normal: null, index: new Uint32Array(out) }
}

/**
 * Move each vertex toward the average of its neighbours, `weight(x, y, z)` of
 * the way. Alternating a shrink with a slightly larger swell (Taubin) keeps
 * the volume; `swell = 0` flattens instead.
 */
function relax(mesh, rounds, weight = () => 1, swell = -0.53) {
  const { position, index } = mesh
  const count = position.length / 3
  const near = Array.from({ length: count }, () => new Set())
  for (let i = 0; i < index.length; i += 3)
    for (let k = 0; k < 3; k++) {
      near[index[i + k]].add(index[i + ((k + 1) % 3)])
      near[index[i + k]].add(index[i + ((k + 2) % 3)])
    }
  const weights = Float32Array.from({ length: count }, (_, v) =>
    weight(position[v * 3], position[v * 3 + 1], position[v * 3 + 2]),
  )
  for (let round = 0; round < rounds; round++)
    for (const factor of swell ? [0.5, swell] : [0.5]) {
      const next = new Float32Array(position)
      for (let v = 0; v < count; v++) {
        if (!weights[v] || !near[v].size) continue
        for (let k = 0; k < 3; k++) {
          let sum = 0
          for (const n of near[v]) sum += position[n * 3 + k]
          next[v * 3 + k] +=
            factor * weights[v] * (sum / near[v].size - position[v * 3 + k])
        }
      }
      position.set(next)
    }
}

/** Points spread over every triangle, no farther apart than `spacing`. */
function sample({ position, index }, spacing) {
  const points = []
  const corner = (v) => [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]]
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [corner(index[i]), corner(index[i + 1]), corner(index[i + 2])]
    const longest = Math.max(
      ...[
        [a, b],
        [b, c],
        [c, a],
      ].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])),
    )
    const steps = Math.max(1, Math.ceil(longest / spacing))
    for (let u = 0; u <= steps; u++)
      for (let v = 0; v <= steps - u; v++)
        for (let k = 0; k < 3; k++)
          points.push(
            a[k] + ((b[k] - a[k]) * u) / steps + ((c[k] - a[k]) * v) / steps,
          )
  }
  return points
}

/**
 * A closed surface wrapped around a point cloud: blurred occupancy, with
 * everything the outside cannot reach filled in, then surface nets.
 */
function shell(points, [CELL, REACH, ISO]) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < points.length; i++) {
    min[i % 3] = Math.min(min[i % 3], points[i])
    max[i % 3] = Math.max(max[i % 3], points[i])
  }
  const pad = REACH * 4
  const dims = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / CELL) + 2 * pad)
  const [nx, ny, nz] = dims
  const at = (x, y, z) => x + nx * (y + ny * z)
  let field = new Float32Array(nx * ny * nz)
  for (let i = 0; i < points.length; i += 3)
    field[
      at(...[0, 1, 2].map((k) => Math.round((points[i + k] - min[k]) / CELL) + pad))
    ] = 1
  const stride = [1, nx, nx * ny]
  for (let pass = 0; pass < 3; pass++)
    for (let axis = 0; axis < 3; axis++) {
      const next = new Float32Array(field.length)
      const step = stride[axis]
      for (let i = 0; i < field.length; i++) {
        let sum = 0
        for (let d = -REACH; d <= REACH; d++) sum += field[i + d * step] ?? 0
        next[i] = sum / (2 * REACH + 1)
      }
      field = next
    }
  const outside = new Uint8Array(field.length)
  const queue = [0]
  outside[0] = 1
  while (queue.length) {
    const i = queue.pop()
    for (const step of stride)
      for (const j of [i - step, i + step])
        if (j >= 0 && j < field.length && !outside[j] && field[j] < ISO) {
          outside[j] = 1
          queue.push(j)
        }
  }
  for (let i = 0; i < field.length; i++)
    if (!outside[i] && field[i] < ISO) field[i] = ISO * 2
  const cellVertex = new Int32Array(field.length).fill(-1)
  const position = [],
    index = []
  const corner = (i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1]
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const g = []
        let mask = 0
        for (let i = 0; i < 8; i++) {
          const [dx, dy, dz] = corner(i)
          g[i] = field[at(x + dx, y + dy, z + dz)] - ISO
          if (g[i] < 0) mask |= 1 << i
        }
        if (mask === 0 || mask === 255) continue
        const sum = [0, 0, 0]
        let crossings = 0
        for (let a = 0; a < 8; a++)
          for (const bit of [1, 2, 4]) {
            const b = a | bit
            if (a & bit || g[a] < 0 === g[b] < 0) continue
            const t = g[a] / (g[a] - g[b])
            const [pa, pb] = [corner(a), corner(b)]
            for (let k = 0; k < 3; k++) sum[k] += pa[k] + t * (pb[k] - pa[k])
            crossings++
          }
        cellVertex[at(x, y, z)] = position.length / 3
        position.push(
          ...[x, y, z].map((c, k) => (c + sum[k] / crossings - pad) * CELL + min[k]),
        )
      }
  for (let z = 1; z < nz - 1; z++)
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        const here = field[at(x, y, z)] < ISO
        for (let axis = 0; axis < 3; axis++) {
          const u = stride[(axis + 1) % 3],
            v = stride[(axis + 2) % 3]
          const i = at(x, y, z)
          if (here === field[i + stride[axis]] < ISO) continue
          const quad = [i, i - u, i - u - v, i - v].map((c) => cellVertex[c])
          if (quad.includes(-1)) continue
          if (here) index.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3])
          else index.push(quad[0], quad[2], quad[1], quad[0], quad[3], quad[2])
        }
      }
  return {
    position: new Float32Array(position),
    normal: null,
    index: new Uint32Array(index),
  }
}

/** Per-vertex ambient occlusion: how much of the nearby hemisphere the part itself blocks. */
function occlusion({ position, normal, index }) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  const bvh = new MeshBVH(geometry)
  // Cosine-weighted directions about +Z, on a Fibonacci spiral.
  const samples = Array.from({ length: AO_RAYS }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / AO_RAYS)
    const phi = i * 2.399963
    return [r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(1 - r * r)]
  })
  const ray = new THREE.Ray()
  const n = new THREE.Vector3(),
    t = new THREE.Vector3(),
    b = new THREE.Vector3()
  const shade = new Uint8Array((position.length / 3) * 4)
  for (let v = 0; v < position.length / 3; v++) {
    n.fromArray(normal, v * 3)
    t.set(n.y, n.z, -n.x).cross(n).normalize()
    b.crossVectors(n, t)
    ray.origin.fromArray(position, v * 3).addScaledVector(n, 0.0006)
    let blocked = 0
    for (const [x, y, z] of samples) {
      ray.direction
        .set(0, 0, 0)
        .addScaledVector(t, x)
        .addScaledVector(b, y)
        .addScaledVector(n, z)
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, AO_REACH)
      if (hit) blocked += 1 - hit.distance / AO_REACH
    }
    const light = 0.38 + 0.62 * (1 - blocked / AO_RAYS) ** 1.6
    shade.fill(Math.round(light * 255), v * 4, v * 4 + 3)
    shade[v * 4 + 3] = 255
  }
  return shade
}

const dir = await mkdtemp(join(tmpdir(), 'anatomy-'))
try {
  execFileSync(
    'unzip',
    [
      '-q',
      '-j',
      zip,
      ...[...new Set(plan.flatMap((part) => part.files))].map((e) => `*/${e}.obj`),
      '-d',
      dir,
    ],
    { maxBuffer: 1 << 26 },
  )
  await MeshoptSimplifier.ready
  await MeshoptEncoder.ready
  const doc = new Document()
  doc.createBuffer()
  const clearcoat = doc.createExtension(KHRMaterialsClearcoat)
  const scene = doc.createScene('anatomy')
  let triangles = 0
  for (const part of plan) {
    let mesh = await read(dir, part.files)
    const original = mesh.index.length / 3
    if (part.look === 'shell') mesh = shell(mesh.position, WRAP)
    if (FUSED.has(part.id)) {
      mesh = shell(sample(mesh, FUSE[0]), FUSE)
      relax(mesh, 5)
    }
    if (mesh.index.length / 3 > part.budget) {
      const [index] = MeshoptSimplifier.simplify(
        mesh.index,
        mesh.position,
        3,
        part.budget * 3,
        0.01,
      )
      mesh = compact({ ...mesh, index })
    }
    if (part.look !== 'shell' && original < COARSE) {
      mesh = weld(mesh)
      for (let pass = original < 800 ? 2 : 1; pass > 0; pass--) mesh = subdivide(mesh)
      relax(mesh, 6)
    }
    if (part.id === 'skin') {
      // The figure stands in for every body: smooth it into a plain mannequin
      // between the legs rather than modelling one sex.
      mesh = weld(mesh)
      const fade = (v, from, to) => Math.min(1, Math.max(0, (v - from) / (to - from)))
      relax(
        mesh,
        240,
        (x, y, z) =>
          fade(0.085 - Math.abs(x), 0, 0.03) *
          fade(y, 0.58, 0.64) *
          fade(0.86 - y, 0, 0.05) *
          fade(z, 0.08, 0.12),
        0,
      )
    }
    mesh.normal ??= normals(mesh)
    const [roughness, coat] = LOOK[part.look]
    const colour = [16, 8, 0].map((s) => (((part.colour >> s) & 255) / 255) ** 2.2)
    const see = part.look === 'shell'
    const primitive = doc
      .createPrimitive()
      .setAttribute(
        'POSITION',
        doc.createAccessor().setType('VEC3').setArray(mesh.position),
      )
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(mesh.normal))
      .setAttribute(
        'COLOR_0',
        doc
          .createAccessor()
          .setType('VEC4')
          .setNormalized(true)
          .setArray(occlusion(mesh)),
      )
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(mesh.index))
      .setMaterial(
        doc
          .createMaterial(part.id)
          .setBaseColorFactor([...colour, see ? 0.42 : 1])
          .setAlphaMode(see ? 'BLEND' : 'OPAQUE')
          .setRoughnessFactor(roughness)
          .setMetallicFactor(0)
          .setExtension(
            'KHR_materials_clearcoat',
            clearcoat
              .createClearcoat()
              .setClearcoatFactor(coat)
              .setClearcoatRoughnessFactor(0.3),
          ),
      )
    scene.addChild(
      doc.createNode(part.id).setMesh(doc.createMesh(part.id).addPrimitive(primitive)),
    )
    triangles += mesh.index.length / 3
    console.log(
      part.id.padEnd(20),
      String(part.files.length).padStart(4) + ' files',
      String(original).padStart(8) + ' →',
      String(mesh.index.length / 3).padStart(6) + ' triangles',
    )
  }
  await doc.transform(
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8 }),
    meshopt({ encoder: MeshoptEncoder, level: 'high' }),
  )
  const glb = await new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRMaterialsClearcoat])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
    .writeBinary(doc)
  await writeFile(
    new URL('../ui/models/anatomy-data.js', import.meta.url),
    '// Generated by build/anatomy.mjs from BodyParts3D 4.0, © The Database Center for Life Science,\n' +
      '// licensed under CC Attribution 4.0 International. Simplified, shaded and repacked as GLB.\n' +
      "export default '" +
      Buffer.from(glb).toString('base64') +
      "'\n",
  )
  console.log(triangles, 'triangles,', glb.length, 'bytes')
} finally {
  await rm(dir, { recursive: true, force: true })
}
