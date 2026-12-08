/**
 * npm run db:setup
 * Creates the schema and seeds demo accounts and simulated infrastructure.
 * Safe to run more than once.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { db, tx } from '../db.js';
import { env } from '../env.js';
import { appendAudit } from '../audit/chain.js';
import { getGraph } from '../agent/graph.js';

const DEMO_USERS = [
  { email: 'captain@safeship.dev', name: 'Captain Ada', role: 'captain' },
  { email: 'crew@safeship.dev', name: 'Deckhand Lin', role: 'crew' },
  { email: 'admiral@safeship.dev', name: 'Admiral Rao', role: 'admiral' },
] as const;

async function main() {
  const schema = await readFile(fileURLToPath(new URL('./schema.sql', import.meta.url)), 'utf8');
  await db().query(schema);
  console.log('✓ schema applied');

  const hash = await bcrypt.hash(env().DEMO_PASSWORD, 12);
  await tx(async (c) => {
    for (const u of DEMO_USERS) {
      await c.query(
        `INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, password_hash = EXCLUDED.password_hash`,
        [u.email, u.name, hash, u.role],
      );
    }
    await c.query(
      `INSERT INTO secrets (name) VALUES ('PROD_DB_PASSWORD'), ('STRIPE_API_KEY'), ('GITHUB_DEPLOY_KEY')
       ON CONFLICT (name) DO NOTHING`,
    );
    const live = await c.query(`SELECT 1 FROM deployments WHERE env = 'production' AND status = 'live'`);
    if (live.rowCount === 0) {
      await c.query(
        `INSERT INTO deployments (env, ref, status, deployed_by) VALUES
           ('production', 'v1.4.2', 'live', 'admiral@safeship.dev'),
           ('staging',    'v1.5.0-rc1', 'live', 'captain@safeship.dev')`,
      );
    }
    const audited = await c.query('SELECT 1 FROM audit_log LIMIT 1');
    if (audited.rowCount === 0) {
      await appendAudit(c, { actor: 'system', eventType: 'system.seeded', payload: { users: DEMO_USERS.length } });
    }
  });
  console.log(`✓ seeded ${DEMO_USERS.length} demo users (password = DEMO_PASSWORD from .env)`);
  await getGraph(); // creates LangGraph's checkpoint tables
  console.log('✓ agent checkpoint tables ready');
}

main()
  .then(() => db().end())
  .catch(async (err) => {
    console.error('✗ setup failed:', err.message);
    await db().end().catch(() => {});
    process.exit(1);
  });
