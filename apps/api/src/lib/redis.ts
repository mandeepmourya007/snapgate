// Shared Redis client used for general-purpose caching.
// BullMQ creates its own separate connections — this one is for everything else.
import { Redis } from 'ioredis'
import { env } from '../config/env'

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null, // required when used alongside BullMQ
  enableReadyCheck: false,
})

redis.on('error', (err) => console.error('[redis] connection error:', err.message))
