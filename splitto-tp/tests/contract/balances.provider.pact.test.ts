import { describe, it, beforeAll, afterAll } from 'vitest';
import { Verifier } from '@pact-foundation/pact';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../src/server';
import type { Server } from 'node:http';
import express from 'express';

const __dirname = dirname(fileURLToPath(import.meta.url));

let pgContainer: StartedPostgreSqlContainer;
let pool: Pool;
let server: Server;
let providerPort: number;

const GROUP_ID = 'group-1';
const MEMBER_A_ID = 'member-a';
const MEMBER_B_ID = 'member-b';
const MEMBER_C_ID = 'member-c';

beforeAll(async () => {
  pgContainer = await new PostgreSqlContainer('postgres:16-alpine')
    .withDatabase('splitto_pact')
    .withUsername('splitto')
    .withPassword('splitto')
    .start();

  pool = new Pool({
    host: pgContainer.getHost(),
    port: pgContainer.getPort(),
    database: pgContainer.getDatabase(),
    user: pgContainer.getUsername(),
    password: pgContainer.getPassword(),
  });

  const migrationSql = readFileSync(
    join(__dirname, '..', '..', 'migrations', '001-initial.sql'),
    'utf-8',
  );
  await pool.query(migrationSql);

  const app = createApp(pool);

  // Add a state-setup endpoint so Pact can drive provider state
  app.post('/_pact/provider-states', express.json(), async (req, res) => {
    const { state } = req.body as { state: string };

    if (state === 'group-1 a 3 membres et 2 dépenses') {
      await pool.query('TRUNCATE expenses CASCADE');
      await pool.query('TRUNCATE members CASCADE');
      await pool.query('TRUNCATE groups CASCADE');

      await pool.query(
        `INSERT INTO groups (id, name, currency) VALUES ($1, $2, $3)`,
        [GROUP_ID, 'Test Group', 'EUR'],
      );
      for (const [id, name, email] of [
        [MEMBER_A_ID, 'Alice', 'alice@example.com'],
        [MEMBER_B_ID, 'Bob', 'bob@example.com'],
        [MEMBER_C_ID, 'Carol', 'carol@example.com'],
      ]) {
        await pool.query(
          `INSERT INTO members (id, group_id, name, email) VALUES ($1, $2, $3, $4)`,
          [id, GROUP_ID, name, email],
        );
      }
      await pool.query(
        `INSERT INTO expenses
           (id, group_id, description, amount, currency, paid_by, paid_at, split_mode, split_data)
         VALUES
           ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb),
           ($10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb)`,
        [
          'pact-expense-1', GROUP_ID, 'Dinner', 60, 'EUR', MEMBER_A_ID,
          '2024-01-01T12:00:00Z', 'equal',
          JSON.stringify({ mode: 'equal', beneficiaries: [MEMBER_A_ID, MEMBER_B_ID, MEMBER_C_ID] }),
          'pact-expense-2', GROUP_ID, 'Lunch', 30, 'EUR', MEMBER_B_ID,
          '2024-01-02T12:00:00Z', 'equal',
          JSON.stringify({ mode: 'equal', beneficiaries: [MEMBER_A_ID, MEMBER_B_ID, MEMBER_C_ID] }),
        ],
      );
    }

    if (state === 'aucun groupe inexistant') {
      await pool.query('TRUNCATE expenses CASCADE');
      await pool.query('TRUNCATE members CASCADE');
      await pool.query('TRUNCATE groups CASCADE');
    }

    res.json({ description: state });
  });

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      providerPort = (server.address() as { port: number }).port;
      resolve();
    });
  });
}, 60_000);

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await pool?.end();
  await pgContainer?.stop();
});

describe('splitto-api provider contract', () => {
  it('satisfies the consumer contract', async () => {
    await new Verifier({
      provider: 'splitto-api',
      providerBaseUrl: `http://127.0.0.1:${providerPort}`,
      pactUrls: [join(__dirname, '..', '..', 'pacts', 'splitto-frontend-splitto-api.json')],
      providerStatesSetupUrl: `http://127.0.0.1:${providerPort}/_pact/provider-states`,
      logLevel: 'warn',
    }).verifyProvider();
  }, 60_000);
});
