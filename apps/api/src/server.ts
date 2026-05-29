// Creates and configures the Express application
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import compression from 'compression'
import { env } from './config/env'
import { ensureBucket } from './lib/s3'
import imagesRouter from './routes/images.routes'
import { errorHandler } from './middleware/error-handler'

export async function createApp() {
  // Ensure the S3 bucket exists before accepting any requests
  await ensureBucket()

  const app = express()

  app.use(helmet())                                        // sets secure HTTP headers
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }))
  app.use(compression())                                   // gzip responses
  app.use(express.json({ limit: '1mb' }))

  app.get('/health', (_req, res) => res.json({ ok: true }))
  app.use('/api/v1/images', imagesRouter)

  app.use(errorHandler)                                    // must be last — catches all errors

  return app
}
