// Turns the lesson's `model` setting into the viewer's model: a root object
// plus the list of named parts a learner can point at.
import { THREE, parseModel } from '../vendor/engine.js'
import { partIds, partLabel, unpack } from '../quiz.js'

// Formats without colour (OBJ, STL, most PLY) load as plain white. Each part
// then gets its own muted colour, so learners can tell the parts apart.
const PALETTE = [
  0x6c8ebf, 0xd79b5b, 0x82b366, 0xb85450, 0x9673a6, 0xd6b656, 0x5fa8a0,
  0xa0786c,
]
const colourless = (m) =>
  !m.map && !m.vertexColors && m.color && Math.min(...m.color.toArray()) > 0.9

/** One part per mesh; named ancestors with several meshes become groups. */
export function fromScene(scene, animations = []) {
  const found = []
  scene.updateMatrixWorld(true)
  scene.traverse((node) => {
    if (node.isMesh || node.isPoints) found.push(node)
  })
  found.forEach((node, i) => {
    if (!node.isMesh || ![].concat(node.material).every(colourless)) return
    node.material = new THREE.MeshStandardMaterial({
      color: found.length > 1 ? PALETTE[i % PALETTE.length] : 0xb8c4cc,
      roughness: 0.55,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  })
  const names = found.map(
    (node) => node.name || (node.parent !== scene && node.parent?.name) || '',
  )
  const ids = partIds(names)
  const parts = found.map((node, i) => ({
    id: ids[i],
    name: partLabel(names[i]),
    note: '',
    objects: [node],
  }))
  const families = new Map()
  found.forEach((node, i) => {
    for (let up = node.parent; up && up !== scene; up = up.parent) {
      if (!up.name) continue
      if (!families.has(up)) families.set(up, [])
      families.get(up).push(ids[i])
    }
  })
  const groups = [...families]
    .filter(([, members]) => members.length > 1 && members.length < found.length)
    .slice(0, 40)
    .map(([node, members], i) => ({
      id: 'group-' + (i + 1),
      name: partLabel(node.name),
      parts: members,
    }))
  return { root: scene, parts, groups, animations, controls: [], toggles: [] }
}

export async function loadModel(setting) {
  if (setting?.builtin === 'dna')
    return (await import('./dna.js')).build(setting)
  if (setting?.builtin === 'anatomy')
    return (await import('./anatomy.js')).build()
  if (!setting?.data) return null
  const { scene, animations } = await parseModel(
    setting.format,
    await unpack(setting),
  )
  return {
    ...fromScene(scene, animations),
    title: partLabel(setting.name.replace(/\.[a-z0-9]+$/i, '')),
  }
}
