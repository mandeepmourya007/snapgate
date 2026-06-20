// Re-exports the shared Prisma singleton from @snapgate/db.
// All worker services and the API use the same package so the client
// is always generated from one schema and there is no type drift.
export { prisma } from '@snapgate/db'
