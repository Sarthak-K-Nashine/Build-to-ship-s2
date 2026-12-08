/**
 * npm run db:local
 * A real Postgres (PGlite, compiled to WASM) on localhost:5433. No Docker,
 * no install, no account. Data persists in ./.pglite between restarts.
 * Point DATABASE_URL at postgresql://postgres:postgres@localhost:5433/postgres
 */
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const port = Number(process.env.PGLITE_PORT ?? 5433);
const db = await PGlite.create(process.env.PGLITE_DIR ?? './.pglite');
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 20 });
await server.start();
console.log(`🐘 Local Postgres ready on postgresql://postgres:postgres@localhost:${port}/postgres`);

const shutdown = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
