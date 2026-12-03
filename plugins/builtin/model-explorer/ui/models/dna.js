// A B-DNA double helix built from a base sequence. Geometry follows the real
// constraints that make the molecule teachable: 10.5 pairs per turn, antiparallel
// strands, a major and a minor groove, and purine + pyrimidine pairs of equal
// width — so a mismatch visibly bulges or pinches the backbone.
import { THREE } from '../vendor/engine.js'
import { complement } from '../quiz.js'

const RISE = 0.34
const TWIST = (2 * Math.PI) / 10.5
const GROOVE = 0.75
const SUGAR = 0.15
const RING = 0.2
const STEM = 0.1
const GAP = 0.2
const PLATE = 0.075
const TUBE = 0.05

const COLOUR = {
  A: 0x2fa866,
  T: 0xe2483d,
  G: 0xf2b21d,
  C: 0x2f7fd8,
  U: 0x9b5bd6,
  plain: 0x8f9aa6,
  strand: [0xe9e2d6, 0x9fb4d1],
  phosphorus: 0xf07a22,
  oxygen: 0xd8362c,
  bond: 0xbfe6ff,
}
const KIND = {
  A: [
    'Adenine',
    'A purine: two fused rings. Pairs with thymine through two hydrogen bonds.',
  ],
  T: [
    'Thymine',
    'A pyrimidine: one ring. Pairs with adenine through two hydrogen bonds.',
  ],
  G: [
    'Guanine',
    'A purine: two fused rings. Pairs with cytosine through three hydrogen bonds.',
  ],
  C: [
    'Cytosine',
    'A pyrimidine: one ring. Pairs with guanine through three hydrogen bonds.',
  ],
  U: [
    'Uracil',
    'A pyrimidine found in RNA in place of thymine. Pairs with adenine.',
  ],
  sugar: [
    'Deoxyribose sugar',
    'A five-carbon sugar. Its 1′ carbon holds the base; its 3′ and 5′ carbons link to phosphates.',
  ],
  ribose: [
    'Ribose sugar',
    'The sugar of RNA. It carries one more oxygen than deoxyribose.',
  ],
  phosphate: [
    'Phosphate group',
    'Links the 3′ carbon of one sugar to the 5′ carbon of the next, forming the backbone. Its two free oxygens carry the negative charge of DNA.',
  ],
  hbond: ['Hydrogen bonds', ''],
}
const purine = (base) => base === 'A' || base === 'G'
// A hexagon of circumradius RING spans 1.732 RING between opposite edges; the
// pentagon fused to a purine's hexagon adds 1.539 RING.
const ringLength = (base) => RING * (purine(base) ? 3.271 : 1.732)
const baseLength = (base) => STEM + ringLength(base)

const glossy = (color, extra) =>
  new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.32,
    clearcoat: 0.7,
    clearcoatRoughness: 0.25,
    ...extra,
  })

const polygon = (sides, radius, cx, turn) =>
  Array.from({ length: sides }, (_, k) => {
    const angle = turn + (k * 2 * Math.PI) / sides
    return new THREE.Vector2(
      cx + radius * Math.cos(angle),
      radius * Math.sin(angle),
    )
  })
/** A bevelled plate lying flat, from an outline and the ring holes cut in it. */
function plate(outline, holes, depth = PLATE) {
  const shape = new THREE.Shape(outline)
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.reverse()))
  const bevel = 0.016
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 4,
    curveSegments: 1,
  })
  geometry.translate(0, 0, -(depth - 2 * bevel) / 2)
  geometry.rotateX(Math.PI / 2)
  return geometry
}
// Ring outlines run along +X from the sugar side (x = 0) toward the partner.
const PENT = RING / (2 * Math.sin(Math.PI / 5))
const hexAt = (cx) => polygon(6, RING, cx, Math.PI / 6)
const pentCentre = 0.851 * RING
const pyrimidineCentre = 0.866 * RING
const purineCentre = 1.539 * RING + 0.866 * RING
const fused = () => {
  const hex = hexAt(purineCentre)
  const pent = polygon(5, PENT, pentCentre, Math.PI)
  // Around the outside of both rings, skipping the edge they share.
  return [hex[5], hex[0], hex[1], hex[2], pent[4], pent[0], pent[1], hex[3], hex[4]]
}
const GEOMETRY = {
  pyrimidine: plate(hexAt(pyrimidineCentre), [
    polygon(6, RING * 0.5, pyrimidineCentre, Math.PI / 6),
  ]),
  purine: plate(fused(), [
    polygon(6, RING * 0.5, purineCentre, Math.PI / 6),
    polygon(5, PENT * 0.46, pentCentre, Math.PI),
  ]),
  sugar: plate(polygon(5, SUGAR, 0, Math.PI), [], 0.11),
  phosphorus: new THREE.SphereGeometry(0.105, 32, 20),
  oxygen: new THREE.SphereGeometry(0.052, 20, 14),
  stick: new THREE.CylinderGeometry(0.036, 0.036, 1, 16),
  dot: new THREE.SphereGeometry(0.02, 12, 8),
}

/** Fill `group` with the rings of one base, lying along local +X from the sugar. */
function drawBase(group, base, coloured) {
  group.clear()
  const tint = glossy(coloured ? COLOUR[base] : COLOUR.plain)
  tint.userData.colour = COLOUR[base]
  const stem = new THREE.Mesh(GEOMETRY.stick, tint)
  stem.rotation.z = Math.PI / 2
  stem.scale.y = STEM + 0.08
  stem.position.x = STEM / 2 - 0.02
  const rings = new THREE.Mesh(
    purine(base) ? GEOMETRY.purine : GEOMETRY.pyrimidine,
    tint,
  )
  rings.position.x = STEM
  group.add(stem, rings)
}

function endLabel(text) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'rgba(17, 24, 39, 0.82)'
  ctx.beginPath()
  ctx.arc(64, 64, 52, 0, Math.PI * 2)
  ctx.fill()
  ctx.font = '600 58px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#fff'
  ctx.fillText(text, 66, 68)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false }),
  )
  sprite.scale.setScalar(0.34)
  return sprite
}

/** The stretch of a strand's backbone curve that one nucleotide owns. */
class Stretch extends THREE.Curve {
  constructor(curve, from, to) {
    super()
    Object.assign(this, { curve, from, to })
  }
  getPoint(t, target) {
    return this.curve.getPoint(this.from + (this.to - this.from) * t, target)
  }
}

const DEFAULT = 'ATGCCGTAGCTA'

export function build(options = {}) {
  const sequence = options.sequence ?? DEFAULT
  const count = sequence.length
  const mismatch = new Set(options.mismatch ?? [])
  const state = { twist: 1, unzip: 0, colour: true, rna: false }
  const root = new THREE.Group()
  const parts = []
  // strands[s][i] = everything belonging to nucleotide i of strand s.
  const strands = [[], []]
  const bonds = []
  const point = [new THREE.Vector3(), new THREE.Vector3()]

  const part = (id, kind, objects, strand) => {
    const entry = {
      id,
      kind,
      name: KIND[kind][0],
      note: KIND[kind][1],
      objects,
      strand,
    }
    parts.push(entry)
    return entry
  }
  for (let s = 0; s < 2; s++)
    for (let i = 0; i < count; i++) {
      const base =
        s === 0
          ? sequence[i]
          : mismatch.has(i)
            ? sequence[i]
            : complement(sequence[i])
      const n = {
        base,
        present: true,
        sugar: new THREE.Mesh(GEOMETRY.sugar, glossy(COLOUR.strand[s])),
        phosphate: new THREE.Group(),
        tube: new THREE.Mesh(new THREE.BufferGeometry(), glossy(COLOUR.strand[s])),
        rings: new THREE.Group(),
      }
      const atom = glossy(COLOUR.oxygen)
      n.phosphate.add(
        new THREE.Mesh(GEOMETRY.phosphorus, glossy(COLOUR.phosphorus)),
        ...[-1, 1].map((side) => {
          const oxygen = new THREE.Mesh(GEOMETRY.oxygen, atom)
          oxygen.position.set(0.1, side * 0.085, 0)
          return oxygen
        }),
      )
      drawBase(n.rings, base, true)
      root.add(n.sugar, n.phosphate, n.tube, n.rings)
      const tag = `s${s + 1}-`
      n.parts = [
        part(tag + 'b' + (i + 1), base, [n.rings], s),
        part(tag + 'd' + (i + 1), 'sugar', [n.sugar], s),
        part(tag + 'p' + (i + 1), 'phosphate', [n.phosphate, n.tube], s),
      ]
      strands[s].push(n)
    }
  for (let i = 0; i < count; i++) {
    const strong = purine(sequence[i]) ? sequence[i] === 'G' : sequence[i] === 'C'
    const group = new THREE.Group()
    const lines = mismatch.has(i) ? 0 : strong ? 3 : 2
    const glow = new THREE.MeshStandardMaterial({
      color: COLOUR.bond,
      emissive: COLOUR.bond,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    })
    for (let k = 0; k < lines; k++)
      for (let dot = 0; dot < 4; dot++) {
        const bead = new THREE.Mesh(GEOMETRY.dot, glow)
        bead.position.set(
          ((dot + 0.5) / 4 - 0.5) * (GAP - 0.02),
          0,
          (k - (lines - 1) / 2) * 0.115,
        )
        group.add(bead)
      }
    if (lines) {
      // The beads are too small to tap, so the gap they span answers for them.
      const reach = new THREE.Mesh(
        new THREE.BoxGeometry(GAP, 0.1, lines * 0.115 + 0.06),
        glow,
      )
      reach.visible = false
      reach.userData.reach = true
      group.add(reach)
    }
    root.add(group)
    const entry = lines && part('h' + (i + 1), 'hbond', [group])
    if (entry)
      entry.note = strong
        ? 'Three hydrogen bonds hold guanine and cytosine together — the stronger pair.'
        : 'Two hydrogen bonds hold adenine and thymine together.'
    bonds.push({ group, entry })
  }
  const ends = ['5′', '3′', '3′', '5′'].map(endLabel)
  root.add(...ends)

  const out = new THREE.Vector3()

  function layout() {
    const phi = Math.PI - GROOVE * state.twist
    const centres = [[], []]
    for (let i = 0; i < count; i++) {
      const [a, b] = [strands[0][i], strands[1][i]]
      const chord =
        2 * SUGAR + baseLength(a.base) + baseLength(b.base) + GAP
      const radius = chord / (2 * Math.sin(phi / 2))
      const theta = (i - (count - 1) / 2) * TWIST * state.twist
      const y = (i - (count - 1) / 2) * RISE
      point[0].set(radius * Math.cos(theta), y, radius * Math.sin(theta))
      point[1].set(
        radius * Math.cos(theta + phi),
        y,
        radius * Math.sin(theta + phi),
      )
      // The fork opens from the top: each pair parts once the one above it has.
      const open = THREE.MathUtils.clamp(
        (state.unzip * (count + 2) - (count - 1 - i)) / 2,
        0,
        1,
      )
      const across = point[1].clone().sub(point[0]).normalize()
      point[0].addScaledVector(across, -open * 0.9)
      point[1].addScaledVector(across, open * 0.9)
      ;[a, b].forEach((n, s) => {
        const toward = s ? across.clone().negate() : across
        n.sugar.position.copy(point[s])
        n.sugar.rotation.y = Math.atan2(-toward.z, toward.x)
        n.rings.position.copy(point[s]).addScaledVector(toward, SUGAR)
        n.rings.rotation.y = Math.atan2(-toward.z, toward.x)
        centres[s][i] = point[s].clone()
      })
      const { group } = bonds[i]
      group.position
        .copy(point[0])
        .addScaledVector(across, SUGAR + baseLength(a.base) + GAP / 2)
      group.rotation.y = Math.atan2(-across.z, across.x)
      group.visible = b.present && open < 0.12
    }
    // Strand 1 runs 5′→3′ upward, strand 2 downward, so each phosphate sits
    // on the 5′ side of its own sugar. One smooth curve per strand threads
    // phosphate, sugar, phosphate, sugar … and each nucleotide draws its stretch.
    for (let s = 0; s < 2; s++) {
      const step = s ? 1 : -1
      const thread = []
      for (let k = 0; k < count; k++) {
        const i = s ? count - 1 - k : k
        const n = strands[s][i]
        const own = centres[s][i]
        const before = centres[s][i + step]
        const at = before
          ? own.clone().add(before).multiplyScalar(0.5)
          : own.clone().setY(own.y + step * RISE * 0.55)
        out.set(at.x, 0, at.z).normalize()
        at.addScaledVector(out, 0.16)
        n.phosphate.position.copy(at)
        n.phosphate.rotation.y = Math.atan2(-out.z, out.x)
        thread.push(at, own)
      }
      const curve = new THREE.CatmullRomCurve3(thread, false, 'centripetal')
      const last = thread.length - 1
      for (let k = 0; k < count; k++) {
        const n = strands[s][s ? count - 1 - k : k]
        const next = strands[s][s ? count - 2 - k : k + 1]
        n.tube.geometry.dispose()
        // From its own phosphate to halfway toward the next one, or to the
        // sugar when the next nucleotide has not been placed yet.
        n.tube.geometry = new THREE.TubeGeometry(
          new Stretch(
            curve,
            Math.max(0, 2 * k - 0.5) / last,
            Math.min(last, 2 * k + (next?.present ? 1.5 : 1)) / last,
          ),
          20,
          TUBE,
          12,
        )
        for (const o of [n.sugar, n.phosphate, n.rings, n.tube])
          o.visible = n.present
      }
    }
    const lift = RISE * 1.25
    ends[0].position.copy(centres[0][0]).setY(centres[0][0].y - lift)
    ends[1].position.copy(centres[0].at(-1)).setY(centres[0].at(-1).y + lift)
    ends[2].position.copy(centres[1][0]).setY(centres[1][0].y - lift)
    ends[3].position.copy(centres[1].at(-1)).setY(centres[1].at(-1).y + lift)
    ends[2].visible = strands[1][0].present
    ends[3].visible = strands[1].at(-1).present
  }

  function recolour() {
    root.traverse((node) => {
      const colour = node.material?.userData.colour
      if (colour !== undefined)
        node.material.color.setHex(state.colour ? colour : COLOUR.plain)
    })
  }

  function setPartner(i, base) {
    const n = strands[1][i]
    n.present = !!base
    if (base) {
      n.base = base
      drawBase(n.rings, base, state.colour)
      Object.assign(n.parts[0], {
        kind: base,
        name: KIND[base][0],
        note: KIND[base][1],
      })
      const sugar = state.rna ? 'ribose' : 'sugar'
      Object.assign(n.parts[1], {
        kind: sugar,
        name: KIND[sugar][0],
        note: KIND[sugar][1],
      })
    }
  }

  layout()
  const kinds = (...wanted) =>
    parts.filter((p) => wanted.includes(p.kind)).map((p) => p.id)
  return {
    title: 'DNA double helix',
    root,
    parts,
    animations: [],
    layers: ['strand1', 'strand2', 'backbone', 'hbonds'],
    get groups() {
      return [
        { id: 'A', name: 'Adenine', parts: kinds('A') },
        { id: 'T', name: 'Thymine', parts: kinds('T') },
        { id: 'G', name: 'Guanine', parts: kinds('G') },
        { id: 'C', name: 'Cytosine', parts: kinds('C') },
        { id: 'purines', name: 'Purines', parts: kinds('A', 'G') },
        { id: 'pyrimidines', name: 'Pyrimidines', parts: kinds('C', 'T', 'U') },
        { id: 'sugars', name: 'Sugars', parts: kinds('sugar', 'ribose') },
        { id: 'phosphates', name: 'Phosphate groups', parts: kinds('phosphate') },
        {
          id: 'backbone',
          name: 'Sugar–phosphate backbone',
          parts: kinds('sugar', 'ribose', 'phosphate'),
        },
        { id: 'hbonds', name: 'Hydrogen bonds', parts: kinds('hbond') },
        {
          id: 'strand1',
          name: 'Strand 1',
          parts: parts.filter((p) => p.strand === 0).map((p) => p.id),
        },
        {
          id: 'strand2',
          name: 'Strand 2',
          parts: parts.filter((p) => p.strand === 1).map((p) => p.id),
        },
      ]
    },
    legend: ['A', 'T', 'G', 'C'].map((base) => ({
      label: KIND[base][0],
      colour: COLOUR[base],
    })),
    controls: [
      {
        id: 'twist',
        label: 'Twist',
        hint: 'Unwind the helix into a flat ladder.',
        value: 1,
        apply(value) {
          state.twist = value
          layout()
        },
      },
      {
        id: 'unzip',
        label: 'Unzip',
        hint: 'Break the hydrogen bonds, as helicase does before copying.',
        value: 0,
        apply(value) {
          state.unzip = value
          layout()
        },
      },
    ],
    toggles: [
      {
        id: 'colour',
        label: 'Colour bases by type',
        value: true,
        apply(value) {
          state.colour = value
          recolour()
        },
      },
    ],
    pairing: {
      // Rebuilding a strand is easiest to follow on the untwisted ladder.
      controls: { twist: 0, unzip: 0 },
      length: count,
      template: (i) => sequence[i],
      /** Strip strand 2 so the learner can rebuild it, as DNA or as an RNA copy. */
      clear(rna) {
        state.rna = rna
        for (let i = 0; i < count; i++) setPartner(i, null)
        layout()
      },
      place(i, base) {
        setPartner(i, base)
        layout()
      },
      baseIds: (i) => [`s1-b${i + 1}`, `s2-b${i + 1}`],
      colour: (base) => COLOUR[base],
    },
  }
}
