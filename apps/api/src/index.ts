// Entry point — boots the Express app and starts the HTTP server
import './config/env'
import { createApp } from './server'
import { env } from './config/env'
import { prisma } from './lib/prisma'
import { redis } from './lib/redis'

async function main() {
  const app = await createApp()

  const server = app.listen(env.PORT, () => {
    console.log(`[api] snapgate running on http://localhost:${env.PORT}`)
  })

  // Graceful shutdown — close server, then release DB and Redis connections
  async function shutdown() {
    console.log('[api] shutting down...')
    server.close(async () => {
      await prisma.$disconnect()
      redis.disconnect()
      process.exit(0)
    })
    // Force exit if shutdown takes longer than 10 seconds
    setTimeout(() => process.exit(1), 10_000)
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main().catch((err) => {
  console.error('[api] failed to start:', err)
  process.exit(1)
})
