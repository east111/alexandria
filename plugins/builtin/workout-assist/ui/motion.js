export const MAX_MS = 12000
// Spacing of the recorded poses, and the faster pace of live tracking.
export const SAMPLE_MS = 125
export const LIVE_MS = 66
const GAP_MS = 400
const DEG = 180 / Math.PI
export const EDGES = [
  [5, 6],
  [5, 7],
  [7, 9],
  [6, 8],
  [8, 10],
  [5, 11],
  [6, 12],
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
]
const LIMBS = [
  ['left arm', 5, 7],
  ['left forearm', 7, 9],
  ['right arm', 6, 8],
  ['right forearm', 8, 10],
  ['left thigh', 11, 13],
  ['left shin', 13, 15],
  ['right thigh', 12, 14],
  ['right shin', 14, 16],
]
export const visible = (p) => p[2] >= 35

// Clockwise angle on screen of the line from a to b, from straight up.
const heading = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]) * DEG

// The torso's lean on screen and each clearly visible limb's direction relative to the torso, so
// the comparison ignores body size, position and how the camera frames the person.
function limbs(pose) {
  const sides = [
    [11, 5],
    [12, 6],
  ].filter((side) => side.every((i) => visible(pose[i])))
  if (!sides.length) return []
  const middle = (end) =>
    [0, 1].map(
      (axis) =>
        sides.reduce((sum, side) => sum + pose[side[end]][axis], 0) /
        sides.length,
    )
  const hips = middle(0),
    shoulders = middle(1)
  const torso = Math.hypot(shoulders[0] - hips[0], shoulders[1] - hips[1])
  if (!torso) return []
  const lean = heading(hips, shoulders)
  const found = [
    {
      name: 'chest',
      from: hips,
      length: torso,
      heading: lean,
      angle: lean,
      weight: Math.min(...sides.flat().map((i) => pose[i][2])) / 100,
    },
  ]
  for (const [name, a, b] of LIMBS) {
    const length = Math.hypot(pose[b][0] - pose[a][0], pose[b][1] - pose[a][1])
    // A limb pointing at the camera has no reliable direction on screen.
    if (!visible(pose[a]) || !visible(pose[b]) || length < torso * 0.2) continue
    const direction = heading(pose[a], pose[b])
    found.push({
      name,
      from: pose[a],
      length,
      heading: direction,
      angle: direction - lean,
      weight: Math.min(pose[a][2], pose[b][2]) / 100,
    })
  }
  return found
}
// A pose needs its torso and three limbs to be compared.
export const trackable = (pose) => limbs(pose).length >= 4

// The coach seen in a mirror: left and right keypoints swap and the picture flips across.
const mirror = (pose) =>
  pose.map((_, i) => {
    const [x, y, score] = pose[i && (i % 2 ? i + 1 : i - 1)]
    return [1000 - x, y, score]
  })

// Each limb both poses show, with the turn in degrees (clockwise on screen) that would bring the
// learner's limb to the coach's direction. Worst first. The learner follows the coach as in a
// mirror, so the learner's left arm copies the coach's right; limbs keep the learner's names.
export function compare(live, target) {
  const goals = new Map(limbs(mirror(target)).map((limb) => [limb.name, limb]))
  return limbs(live)
    .filter((limb) => goals.has(limb.name))
    .map((limb) => {
      const goal = goals.get(limb.name)
      let turn = goal.angle - limb.angle
      turn -= 360 * Math.round(turn / 360)
      return {
        ...limb,
        turn,
        delta: Math.abs(turn),
        weight: Math.min(limb.weight, goal.weight),
      }
    })
    .sort((a, b) => b.delta - a.delta)
}

// Where the learner's limb would end on screen if it pointed the way the coach's does.
export function goal(limb) {
  const angle = (limb.heading + limb.turn) / DEG
  return [
    limb.from[0] + limb.length * Math.sin(angle),
    limb.from[1] - limb.length * Math.cos(angle),
  ]
}
export function cue(limb) {
  const end = limb.from[1] - limb.length * Math.cos(limb.heading / DEG)
  const rise = (end - goal(limb)[1]) / limb.length
  const verb = Math.abs(rise) < 0.03 ? 'Move' : rise > 0 ? 'Raise' : 'Lower'
  // To the nearest 5° so the number stays readable while the learner moves.
  return `${verb} your ${limb.name} · ${Math.round(limb.delta / 5) * 5}° off`
}

// Offsets from the playback time that a learner may lead or trail the coach by, nearest first.
const OFFSETS = Array.from(
  { length: 13 },
  (_, i) => (i % 2 ? -50 : 50) * Math.ceil(i / 2),
)
// Compares the learner with the coach's best-matching pose within 300 ms of the playback time, so
// following a moment late is not reported as a wrong pose. Playback loops every `duration` ms.
export function follow(live, frames, time, duration) {
  if (!poseAt(frames, time)) return null
  let best = null
  for (const offset of OFFSETS) {
    const target = poseAt(frames, (time + offset + duration) % duration)
    const matched = target ? compare(live, target) : []
    if (matched.length < 4) continue
    const total = (value) => matched.reduce((sum, limb) => sum + value(limb), 0)
    const cost =
      total((limb) => limb.weight * limb.delta) / total((limb) => limb.weight)
    if (!best || cost < best.cost) best = { limbs: matched, offset, cost }
  }
  return best
}

// Names one limb to correct. A limb is named only after staying off for about half a second and
// stays named until it is corrected or another is clearly worse, so the advice does not flicker.
// The tracked error rises slowly and falls at once, so a corrected limb is released immediately.
// Uncertain keypoints count for less, and no single sample counts for more than 45°, so a
// keypoint that jumps for a frame or two is never called out.
export function createAdviser() {
  let errors = new Map(),
    last = -Infinity,
    named = null
  return (matched, ms) => {
    const gain = ms - last > GAP_MS ? 0 : 1 - Math.exp((last - ms) / 350)
    last = ms
    errors = new Map(
      matched.map((limb) => {
        const error = gain ? (errors.get(limb.name) ?? 0) : 0
        const off = Math.min(limb.delta, 45)
        const risen = error + gain * limb.weight * (off - error)
        return [limb.name, Math.min(off, risen)]
      }),
    )
    const worst = [...errors].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
    const held = errors.get(named) ?? 0
    if (held < 12 || worst[1] > held + 10)
      named = worst[1] >= 18 ? worst[0] : null
    return matched.find((limb) => limb.name === named) ?? null
  }
}

// One-Euro filter (Casiez, Roussel and Vogel, 2012) on every keypoint: steady while the body is
// still, little lag while it moves. Speed is measured in body sizes per second, so one setting
// suits people near and far. A keypoint starts afresh after it is lost.
export function createSmoother() {
  let state = [],
    last = -Infinity
  const blend = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
  return (pose, ms) => {
    const dt = (ms - last) / 1000
    last = ms
    if (!(dt > 0 && dt * 1000 <= GAP_MS)) state = []
    const shown = pose.filter(visible)
    const size = Math.max(
      1,
      ...[0, 1].map((axis) => {
        const values = shown.map((p) => p[axis])
        return Math.max(...values) - Math.min(...values)
      }),
    )
    state = pose.map((p, i) => {
      const old = state[i]
      if (!visible(p)) return null
      if (!old) return { at: [p[0], p[1]], speed: [0, 0] }
      const speed = old.speed.map(
        (v, axis) => v + blend(1, dt) * ((p[axis] - old.at[axis]) / dt - v),
      )
      const cutoff = 1.5 + (8 * Math.hypot(...speed)) / size
      const at = old.at.map((v, axis) => v + blend(cutoff, dt) * (p[axis] - v))
      return { at, speed }
    })
    return pose.map((p, i) => (state[i] ? [...state[i].at, p[2]] : p))
  }
}

// MoveNet reads the next frame from a square around the body it last saw, so a person standing
// back still fills the model's input. Follows the crop-region rule of TensorFlow's MoveNet
// detector, on the 0–1000 square that the keypoints use.
export const FULL_FRAME = { x: 0, y: 0, size: 1000 }
export function cropAround(pose) {
  const seen = (i) => pose[i][2] >= 20
  if (!(seen(5) || seen(6)) || !(seen(11) || seen(12))) return FULL_FRAME
  const x = (pose[11][0] + pose[12][0]) / 2,
    y = (pose[11][1] + pose[12][1]) / 2
  let half = 50
  pose.forEach((p, i) => {
    const reach = Math.max(Math.abs(p[0] - x), Math.abs(p[1] - y))
    if ([5, 6, 11, 12].includes(i)) half = Math.max(half, reach * 1.9)
    if (seen(i)) half = Math.max(half, reach * 1.2)
  })
  half = Math.min(half, Math.max(x, 1000 - x, y, 1000 - y))
  return half > 500 ? FULL_FRAME : { x: x - half, y: y - half, size: half * 2 }
}

export function validFrames(frames) {
  return (
    Array.isArray(frames) &&
    frames.length >= 4 &&
    frames.length <= 100 &&
    frames.every((frame, i) => {
      return (
        Array.isArray(frame) &&
        frame.length === 2 &&
        Number.isInteger(frame[0]) &&
        frame[0] >= 0 &&
        frame[0] <= MAX_MS &&
        (!i || frame[0] > frames[i - 1][0]) &&
        Array.isArray(frame[1]) &&
        frame[1].length === 17 &&
        frame[1].every(
          (p) =>
            Array.isArray(p) &&
            p.length === 3 &&
            p.every(Number.isFinite) &&
            p[2] >= 0 &&
            p[2] <= 100 &&
            Math.abs(p[0]) <= 2000 &&
            Math.abs(p[1]) <= 2000,
        )
      )
    })
  )
}

// The coach's pose at `time`, blended between the recorded poses around it. Never shows an old
// pose during a gap in the coach's tracking.
export function poseAt(frames, time) {
  const next = frames.findIndex(([ms]) => ms > time)
  const before = next < 0 ? frames.at(-1) : frames[next - 1],
    after = frames[next]
  if (before && after && after[0] - before[0] <= 2 * GAP_MS) {
    const mix = (time - before[0]) / (after[0] - before[0])
    return before[1].map(([x, y, score], i) => {
      const [toX, toY, toScore] = after[1][i]
      return [
        x + (toX - x) * mix,
        y + (toY - y) * mix,
        Math.min(score, toScore),
      ]
    })
  }
  const nearest =
    !before || (after && after[0] - time < time - before[0]) ? after : before
  return Math.abs(nearest[0] - time) <= GAP_MS ? nearest[1] : null
}

export function armRaise() {
  const frames = []
  for (let ms = 0; ms <= 4000; ms += SAMPLE_MS) {
    const pose = Array.from({ length: 17 }, () => [500, 220, 0])
    const angle = ((1 - Math.cos((ms / 4000) * 2 * Math.PI)) * Math.PI) / 4
    for (const [side, sign] of [
      [0, 1],
      [1, -1],
    ]) {
      const shoulder = 500 + sign * 70
      pose[5 + side] = [shoulder, 300, 100]
      for (const [i, len] of [
        [7, 105],
        [9, 210],
      ]) {
        pose[i + side] = [
          Math.round(shoulder + sign * len * Math.sin(angle)),
          Math.round(300 + len * Math.cos(angle)),
          100,
        ]
      }
      pose[11 + side] = [500 + sign * 55, 530, 100]
      pose[13 + side] = [500 + sign * 60, 690, 100]
      pose[15 + side] = [500 + sign * 68, 850, 100]
    }
    frames.push([ms, pose])
  }
  return frames
}
