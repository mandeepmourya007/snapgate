import '@tensorflow/tfjs-backend-wasm'
import * as tf from '@tensorflow/tfjs'
// node-wasm entry uses tfjs + tfjs-backend-wasm — no native bindings, works on Node 22 / arm64
import * as faceapi from '@vladmandic/face-api/dist/face-api.node-wasm.js'
import sharp from 'sharp'
import path from 'path'

const MODELS_DIR = path.resolve(__dirname, '../../../models')

// Resize input image to this before running detection (caps memory use, keeps faces detectable)
const DETECTION_RESIZE_PX = 640
// TinyFaceDetector internal grid size — must be a multiple of 32; 416 is the recommended default
const DETECTION_INPUT_SIZE = 416
// Lower threshold = more sensitive; catches distant/small faces at the cost of more false positives
const DETECTION_SCORE_THRESHOLD = 0.3

let modelLoaded = false

export async function ensureFaceModel(): Promise<void> {
  if (modelLoaded) return
  await tf.setBackend('wasm')
  await tf.ready()
  await faceapi.nets.tinyFaceDetector.loadFromDisk(MODELS_DIR)
  modelLoaded = true
}

export interface FaceDetection {
  count: number
  imageWidth: number
  imageHeight: number
  boxes: Array<{ x: number; y: number; width: number; height: number; score: number }>
}

export async function detectFaces(buffer: Buffer): Promise<FaceDetection> {
  await ensureFaceModel()

  const { data, info } = await sharp(buffer)
    .removeAlpha()
    .resize(DETECTION_RESIZE_PX, DETECTION_RESIZE_PX, { fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true })

  const { width, height } = info

  const tensor = tf.tensor3d(new Int32Array(data), [height, width, 3], 'int32')

  let detections: faceapi.FaceDetection[]
  try {
    detections = await faceapi.detectAllFaces(
      tensor as unknown as faceapi.TNetInput,
      new faceapi.TinyFaceDetectorOptions({
        inputSize: DETECTION_INPUT_SIZE,
        scoreThreshold: DETECTION_SCORE_THRESHOLD,
      }),
    )
  } finally {
    tensor.dispose()
  }

  return {
    count: detections.length,
    imageWidth: width,
    imageHeight: height,
    boxes: detections.map((d) => ({
      x: d.box.x,
      y: d.box.y,
      width: d.box.width,
      height: d.box.height,
      score: d.score,
    })),
  }
}
