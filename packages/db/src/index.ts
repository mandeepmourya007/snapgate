// Shared Prisma client singleton — imported by all worker services and the API.
// Keeps a single connection pool per process via globalThis caching.
import { PrismaClient } from '@prisma/client'

export { Prisma, PrismaClient } from '@prisma/client'
export type { Image, ImageVariant } from '@prisma/client'
export { ImageStatus, ProcessingStatus, VariantType } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}
