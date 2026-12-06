import * as tf from '@tensorflow/tfjs-core'
import '@tensorflow/tfjs-backend-webgl'
import '@tensorflow/tfjs-backend-cpu'
import { loadGraphModel } from '@tensorflow/tfjs-converter'
import graph from 'pose-graph'
import weights from 'pose-weights'
import { FULL_FRAME, cropAround } from '../ui/motion.js'

export async function openDetector() {
  if (!(await tf.setBackend('webgl'))) await tf.setBackend('cpu')
  const model = await loadGraphModel(
    tf.io.fromMemory({
      modelTopology: graph.modelTopology,
      weightSpecs: graph.weightsManifest[0].weights,
      weightData: weights.buffer,
    }),
  )
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let crop = FULL_FRAME
  return {
    // Keypoints are [x, y, score]: x and y on a 0–1000 square that letterboxes the camera frame,
    // which preserves angles on portrait and landscape cameras, and score from 0 to 100.
    async detect(video) {
      // One unit of that square in video pixels, and where the frame's corner lies on it.
      const unit = Math.max(video.videoWidth, video.videoHeight) / 1000
      const left = (1000 - video.videoWidth / unit) / 2
      const top = (1000 - video.videoHeight / unit) / 2
      const { x, y, size: span } = crop
      const zoom = size / span
      ctx.resetTransform()
      ctx.fillStyle = 'black'
      ctx.fillRect(0, 0, size, size)
      ctx.setTransform(
        zoom / unit,
        0,
        0,
        zoom / unit,
        (left - x) * zoom,
        (top - y) * zoom,
      )
      ctx.drawImage(video, 0, 0, video.videoWidth, video.videoHeight)
      const output = tf.tidy(() =>
        model.execute(tf.expandDims(tf.browser.fromPixels(canvas), 0)),
      )
      try {
        const data = await output.data()
        const pose = Array.from({ length: 17 }, (_, i) => [
          x + data[3 * i + 1] * span,
          y + data[3 * i] * span,
          Math.round(data[3 * i + 2] * 100),
        ])
        crop = cropAround(pose)
        return pose
      } finally {
        output.dispose()
      }
    },
    close() {
      model.dispose()
    },
  }
}
