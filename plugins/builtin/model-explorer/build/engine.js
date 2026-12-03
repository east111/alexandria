// Source of ui/vendor/engine.js: three.js plus every loader the plugin offers.
// The plugin CSP is `connect-src 'none'`, so nothing here may fetch — models
// arrive as bytes and go through each loader's parse().
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js'
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js'
import { AMFLoader } from 'three/addons/loaders/AMFLoader.js'
import { USDLoader } from 'three/addons/loaders/USDLoader.js'
import { TDSLoader } from 'three/addons/loaders/TDSLoader.js'
import { VRMLLoader } from 'three/addons/loaders/VRMLLoader.js'
import { PDBLoader } from 'three/addons/loaders/PDBLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

// GLTFLoader decodes textures with fetch() when createImageBitmap exists.
// Without it, it uses <img> elements, which the CSP allows for blob: and data:.
try {
  globalThis.createImageBitmap = undefined
} catch {
  /* Textures fail to decode on this engine; geometry still loads. */
}

export { THREE, OrbitControls, RoomEnvironment }

export const FORMATS = {
  glb: 'glTF binary',
  gltf: 'glTF (embedded)',
  obj: 'Wavefront OBJ',
  stl: 'STL',
  ply: 'PLY',
  fbx: 'FBX',
  dae: 'COLLADA',
  '3mf': '3MF',
  amf: 'AMF',
  usdz: 'USDZ',
  '3ds': '3D Studio',
  wrl: 'VRML',
  pdb: 'Protein Data Bank',
}

const text = (bytes) => new TextDecoder().decode(bytes)
const buffer = (bytes) =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
const surface = () =>
  new THREE.MeshStandardMaterial({
    color: 0xb8c4cc,
    roughness: 0.55,
    metalness: 0.05,
  })

/** A .gltf file with embedded buffers, repacked as GLB so no buffer is fetched. */
function embeddedGltfToGlb(bytes) {
  const json = JSON.parse(text(bytes))
  const chunks = []
  let length = 0
  const offsets = (json.buffers ?? []).map((b) => {
    const comma = typeof b.uri === 'string' ? b.uri.indexOf(',') : -1
    if (!b.uri?.startsWith('data:') || comma < 0)
      throw Error(
        'This .gltf refers to separate files. Export it as a single .glb instead.',
      )
    const data = Uint8Array.from(atob(b.uri.slice(comma + 1)), (c) =>
      c.charCodeAt(0),
    )
    const at = length
    chunks.push(data)
    length += data.length
    const pad = (4 - (length % 4)) % 4
    if (pad) chunks.push(new Uint8Array(pad))
    length += pad
    return at
  })
  for (const view of json.bufferViews ?? []) {
    view.byteOffset = (view.byteOffset ?? 0) + offsets[view.buffer]
    view.buffer = 0
  }
  json.buffers = length ? [{ byteLength: length }] : []
  let head = new TextEncoder().encode(JSON.stringify(json))
  const pad = (4 - (head.length % 4)) % 4
  if (pad) head = Uint8Array.from([...head, ...Array(pad).fill(0x20)])
  const out = new Uint8Array(12 + 8 + head.length + (length ? 8 + length : 0))
  const view = new DataView(out.buffer)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, out.length, true)
  view.setUint32(12, head.length, true)
  view.setUint32(16, 0x4e4f534a, true)
  out.set(head, 20)
  if (length) {
    let at = 20 + head.length
    view.setUint32(at, length, true)
    view.setUint32(at + 4, 0x004e4942, true)
    at += 8
    for (const chunk of chunks) {
      out.set(chunk, at)
      at += chunk.length
    }
  }
  return out
}

const ELEMENTS = {
  H: 'Hydrogen',
  C: 'Carbon',
  N: 'Nitrogen',
  O: 'Oxygen',
  P: 'Phosphorus',
  S: 'Sulfur',
  FE: 'Iron',
  MG: 'Magnesium',
  ZN: 'Zinc',
  CA: 'Calcium',
  NA: 'Sodium',
  CL: 'Chlorine',
}

/** Ball-and-stick scene with one pickable part per chemical element. */
function molecule(pdb) {
  const group = new THREE.Group()
  const atoms = pdb.json.atoms
  const byElement = new Map()
  for (const atom of atoms) {
    const key = String(atom[4]).toUpperCase()
    if (!byElement.has(key)) byElement.set(key, [])
    byElement.get(key).push(atom)
  }
  const ball = new THREE.IcosahedronGeometry(1, 2)
  const matrix = new THREE.Matrix4()
  for (const [element, list] of byElement) {
    const [r, g, b] = list[0][3]
    const mesh = new THREE.InstancedMesh(
      ball,
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(r / 255, g / 255, b / 255),
        roughness: 0.35,
      }),
      list.length,
    )
    const radius = element === 'H' ? 0.25 : 0.42
    list.forEach(([x, y, z], i) =>
      mesh.setMatrixAt(
        i,
        matrix.makeScale(radius, radius, radius).setPosition(x, y, z),
      ),
    )
    mesh.name = ELEMENTS[element] ?? element
    group.add(mesh)
  }
  const ends = pdb.geometryBonds.getAttribute('position')
  if (ends.count) {
    const sticks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.09, 0.09, 1, 8),
      new THREE.MeshStandardMaterial({ color: 0x9aa4ab, roughness: 0.6 }),
      ends.count / 2,
    )
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0),
      turn = new THREE.Quaternion(),
      size = new THREE.Vector3()
    for (let i = 0; i < ends.count; i += 2) {
      a.fromBufferAttribute(ends, i)
      b.fromBufferAttribute(ends, i + 1)
      const span = b.clone().sub(a)
      turn.setFromUnitVectors(up, span.clone().normalize())
      sticks.setMatrixAt(
        i / 2,
        matrix.compose(
          a.clone().add(b).multiplyScalar(0.5),
          turn,
          size.set(1, span.length(), 1),
        ),
      )
    }
    sticks.name = 'Bonds'
    group.add(sticks)
  }
  return group
}

/**
 * Parse model bytes into `{ scene, animations }`.
 * `format` is a key of FORMATS; anything else is rejected.
 */
export async function parseModel(format, bytes) {
  let scene,
    animations = []
  switch (format) {
    case 'gltf':
      bytes = embeddedGltfToGlb(bytes)
    // falls through
    case 'glb': {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
      const gltf = await loader.parseAsync(buffer(bytes), '')
      scene = gltf.scene
      animations = gltf.animations
      break
    }
    case 'obj':
      scene = new OBJLoader().parse(text(bytes))
      break
    case 'stl':
      scene = new THREE.Mesh(new STLLoader().parse(buffer(bytes)), surface())
      break
    case 'ply': {
      const geometry = new PLYLoader().parse(buffer(bytes))
      const colors = geometry.hasAttribute('color')
      scene = geometry.index
        ? new THREE.Mesh(geometry, surface())
        : new THREE.Points(
            geometry,
            new THREE.PointsMaterial({ size: 0.01, vertexColors: colors }),
          )
      if (geometry.index && colors) scene.material.vertexColors = true
      break
    }
    case 'fbx':
      scene = new FBXLoader().parse(buffer(bytes), '')
      animations = scene.animations ?? []
      break
    case 'dae': {
      const collada = new ColladaLoader().parse(text(bytes), '')
      scene = collada.scene
      animations = collada.scene.animations ?? []
      break
    }
    case '3mf':
      scene = new ThreeMFLoader().parse(buffer(bytes))
      break
    case 'amf':
      scene = new AMFLoader().parse(buffer(bytes))
      break
    case 'usdz':
      scene = new USDLoader().parse(buffer(bytes))
      break
    case '3ds':
      scene = new TDSLoader().parse(buffer(bytes), '')
      break
    case 'wrl':
      scene = new VRMLLoader().parse(text(bytes), '')
      break
    case 'pdb':
      scene = molecule(new PDBLoader().parse(text(bytes)))
      break
    default:
      throw Error('Unsupported model format.')
  }
  if (!scene) throw Error('The file did not contain a model.')
  scene.traverse((node) => {
    if (!node.isMesh) return
    if (!node.geometry.hasAttribute('normal')) node.geometry.computeVertexNormals()
    if (!node.material) node.material = surface()
  })
  return { scene, animations }
}
