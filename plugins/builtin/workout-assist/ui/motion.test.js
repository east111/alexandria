import { expect, it } from 'vitest'
import {
  FULL_FRAME,
  LIVE_MS,
  armRaise,
  compare,
  createAdviser,
  createSmoother,
  cropAround,
  cue,
  follow,
  poseAt,
  trackable,
  validFrames,
} from './motion.js'

const frames = armRaise()
const lowered = frames[0][1]
const raised = poseAt(frames, 2000)
const moved = (pose, change) => pose.map((p, i) => change[i] ?? p)
// Repeatable noise in [-1, 1).
function noise(seed = 1) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 2147483648 - 1
  }
}

it('compares limb directions across different body sizes and positions', () => {
  expect(validFrames(frames)).toBe(true)
  const shifted = raised.map(([x, y, c]) => [x * 0.6 + 20, y * 0.6 - 50, c])
  expect(trackable(shifted)).toBe(true)
  expect(compare(shifted, raised)[0].delta).toBeLessThan(0.001)
  expect(compare(raised, lowered)[0].name).toMatch(/arm/)
})

it('measures limbs against the torso, so leaning the whole body is one correction', () => {
  // Rotate the learner 20° about the hips: only the chest is off.
  const turn = (20 * Math.PI) / 180
  const leaning = raised.map(([x, y, c]) => [
    500 + (x - 500) * Math.cos(turn) - (y - 530) * Math.sin(turn),
    530 + (x - 500) * Math.sin(turn) + (y - 530) * Math.cos(turn),
    c,
  ])
  const [worst, next] = compare(leaning, raised)
  expect(worst.name).toBe('chest')
  expect(worst.delta).toBeCloseTo(20)
  expect(next.delta).toBeLessThan(0.001)
})

// One arm raised to the side, the other hanging, as in the demonstration.
const leftUp = moved(lowered, { 7: raised[7], 9: raised[9] })
const rightUp = moved(lowered, { 8: raised[8], 10: raised[10] })

it('compares the learner with the coach as a mirror image', () => {
  // Facing the coach, the learner copies the arm on the same side of the screen.
  expect(compare(leftUp, rightUp)[0].delta).toBeLessThan(0.001)
  expect(compare(rightUp, leftUp)[0].delta).toBeLessThan(0.001)
  expect(compare(leftUp, leftUp)[0].delta).toBeCloseTo(90)
})

it("names the learner's own limb when copying the coach's other arm", () => {
  // The coach raises their right arm; the learner, arms down, should raise their left.
  const off = compare(lowered, rightUp).filter((limb) => limb.delta > 1)
  expect(off.map((limb) => limb.name)).toEqual(['left arm', 'left forearm'])
  expect(cue(off[0])).toBe('Raise your left arm · 90° off')
  // Raising the same arm as the coach is the wrong arm, named by the learner's side.
  const cues = compare(rightUp, rightUp).map(cue)
  expect(cues).toContain('Lower your right arm · 90° off')
  expect(cues).toContain('Raise your left arm · 90° off')
})

it('says which way to move the limb', () => {
  expect(cue(compare(lowered, raised)[0])).toMatch(
    /^Raise your (left|right) arm · 90° off$/,
  )
  expect(cue(compare(raised, lowered)[0])).toMatch(/^Lower your .* · 90° off$/)
})

it('ignores a limb that points at the camera', () => {
  const [x, y] = raised[7]
  const foreshortened = moved(raised, { 9: [x + 10, y + 40, 100] })
  const names = compare(foreshortened, raised).map((limb) => limb.name)
  expect(names).not.toContain('left forearm')
  expect(names).toContain('right forearm')
})

it('withholds feedback across occlusions and tracking gaps', () => {
  const missing = lowered.map(([x, y]) => [x, y, 10])
  expect(trackable(missing)).toBe(false)
  expect(compare(lowered, missing)).toEqual([])
  expect(poseAt([frames[0], frames.at(-1)], 2000)).toBeNull()
  expect(follow(lowered, [frames[0], frames.at(-1)], 2000, 4000)).toBeNull()
})

it('blends the recorded poses but never bridges a tracking gap', () => {
  const [a, b] = [frames[4], frames[5]]
  const between = poseAt(frames, (a[0] + b[0]) / 2)
  expect(between[9][0]).toBeCloseTo((a[1][9][0] + b[1][9][0]) / 2)
  expect(poseAt(frames, a[0])).toEqual(a[1])
  // A keypoint the coach lost in either pose stays lost.
  const lost = [a, [b[0], moved(b[1], { 9: [0, 0, 5] })]]
  expect(between[9][2]).toBe(100)
  expect(poseAt(lost, a[0] + 10)[9][2]).toBe(5)
  const sparse = [frames[0], frames.at(-1)]
  expect(poseAt(sparse, 300)).toEqual(frames[0][1])
  expect(poseAt(sparse, 3700)).toEqual(frames.at(-1)[1])
  expect(poseAt(sparse, 500)).toBeNull()
  expect(poseAt(frames, 4300)).toEqual(frames.at(-1)[1])
})

it('accepts a learner who follows the coach a moment late', () => {
  const late = poseAt(frames, 750)
  expect(compare(late, poseAt(frames, 1000))[0].delta).toBeGreaterThan(15)
  const match = follow(late, frames, 1000, 4000)
  expect(match.offset).toBe(-250)
  expect(match.limbs[0].delta).toBeLessThan(0.001)
  // Prefers the playback time when the poses match equally.
  expect(follow(lowered, [...frames], 0, 4000).offset).toBe(0)
  // A pose from another part of the movement is still wrong.
  expect(follow(raised, frames, 0, 4000).limbs[0].delta).toBeGreaterThan(60)
})

it('aligns a late learner across the loop of the demonstration', () => {
  const raising = frames.slice(0, 17)
  const match = follow(poseAt(raising, 1850), raising, 100, 2000)
  expect(match.offset).toBe(-250)
  expect(match.limbs[0].delta).toBeLessThan(0.001)
})

it('steadies a still pose without lagging a moving one', () => {
  const random = noise()
  const smooth = createSmoother()
  let raw = 0,
    steadied = 0
  for (let i = 0; i < 90; i++) {
    const shaky = lowered.map(([x, y, c]) => [
      x + random() * 6,
      y + random() * 6,
      c,
    ])
    const pose = smooth(shaky, i * LIVE_MS)
    if (i < 30) continue
    raw += Math.abs(shaky[9][0] - lowered[9][0])
    steadied += Math.abs(pose[9][0] - lowered[9][0])
  }
  expect(steadied).toBeLessThan(raw * 0.5)

  // A wrist sweeping 500 units a second trails by less than one live sample.
  const moving = createSmoother()
  let pose, x
  for (let i = 0; i < 20; i++) {
    x = 300 + (i * LIVE_MS) / 2
    pose = moving(moved(lowered, { 9: [x, 400, 100] }), i * LIVE_MS)
  }
  expect(x - pose[9][0]).toBeGreaterThan(0)
  expect(x - pose[9][0]).toBeLessThan(15)
  expect(pose[9][2]).toBe(100)
})

it('restarts smoothing when tracking is lost', () => {
  const smooth = createSmoother()
  const there = moved(lowered, { 9: [900, 100, 100] })
  smooth(lowered, 0)
  expect(smooth(there, LIVE_MS)[9][0]).toBeLessThan(900)
  // The keypoint disappears, then returns elsewhere.
  const hidden = moved(lowered, { 9: [0, 0, 5] })
  expect(smooth(hidden, 2 * LIVE_MS)[9]).toEqual([0, 0, 5])
  expect(smooth(there, 3 * LIVE_MS)[9]).toEqual([900, 100, 100])
  // The camera loop stalls.
  expect(smooth(lowered, 3 * LIVE_MS + 1000)).toEqual(lowered)
})

it('names a limb only when the error persists', () => {
  const limbs = (left, right = 3, weight = 1) => [
    { name: 'left arm', delta: left, weight },
    { name: 'right arm', delta: right, weight: 1 },
  ]
  const run = (advise, from, samples, ...args) => {
    let named
    for (let i = 0; i < samples; i++)
      named = advise(limbs(...args), (from + i) * LIVE_MS)
    return named?.name ?? null
  }
  // Two samples of a wild keypoint are not enough.
  let advise = createAdviser()
  expect(run(advise, 0, 10, 3)).toBeNull()
  expect(run(advise, 10, 2, 120)).toBeNull()
  expect(run(advise, 12, 10, 3)).toBeNull()

  // 30° off is named within about half a second and held while it stays off.
  advise = createAdviser()
  expect(run(advise, 0, 3, 30)).toBeNull()
  expect(run(advise, 3, 5, 30)).toBe('left arm')
  expect(run(advise, 8, 30, 14)).toBe('left arm')
  // Corrected: released at once.
  expect(run(advise, 38, 1, 5)).toBeNull()
  expect(run(advise, 39, 29, 5)).toBeNull()

  // A clearly worse limb takes over.
  expect(run(advise, 68, 20, 25)).toBe('left arm')
  expect(run(advise, 88, 20, 25, 45)).toBe('right arm')

  // An uncertain keypoint needs longer.
  advise = createAdviser()
  expect(run(advise, 0, 8, 30, 3, 0.4)).toBeNull()
  expect(run(advise, 8, 22, 30, 3, 0.4)).toBe('left arm')

  // A pause in tracking starts over.
  expect(advise(limbs(30), 30 * LIVE_MS + 1000)).toBeNull()
})

it('crops the next frame around the tracked body', () => {
  const distant = lowered.map(([x, y, c]) => [
    300 + (x - 500) * 0.3,
    500 + (y - 500) * 0.3,
    c,
  ])
  const crop = cropAround(distant)
  expect(crop.size).toBeLessThan(300)
  // Centred on the hips, with every tracked keypoint inside.
  expect(crop.x + crop.size / 2).toBeCloseTo(300)
  expect(crop.y + crop.size / 2).toBeCloseTo(509)
  for (const [x, y] of distant.slice(5)) {
    expect(x).toBeGreaterThan(crop.x)
    expect(x).toBeLessThan(crop.x + crop.size)
    expect(y).toBeGreaterThan(crop.y)
    expect(y).toBeLessThan(crop.y + crop.size)
  }
  // The crop moves with the body.
  const stepped = distant.map(([x, y, c]) => [x + 40, y, c])
  expect(cropAround(stepped).x).toBeCloseTo(crop.x + 40)
})

it('searches the whole frame when the torso is lost or fills it', () => {
  const lost = lowered.map(([x, y]) => [x, y, 10])
  expect(cropAround(lost)).toBe(FULL_FRAME)
  const close = lowered.map(([x, y, c]) => [
    500 + (x - 500) * 1.5,
    500 + (y - 500) * 1.5,
    c,
  ])
  expect(cropAround(close)).toBe(FULL_FRAME)
})

it('rejects malformed or unordered recorded lesson content', () => {
  const frames = armRaise()
  expect(validFrames([...frames.slice(0, 4), null])).toBe(false)
  expect(validFrames([...frames].reverse())).toBe(false)
  frames[1][1][8] = [Infinity, 100, 99]
  expect(validFrames(frames)).toBe(false)
})
