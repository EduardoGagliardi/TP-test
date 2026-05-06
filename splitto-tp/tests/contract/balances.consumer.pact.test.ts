import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PactV3, MatchersV3 } from '@pact-foundation/pact';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const { like, eachLike } = MatchersV3;

const provider = new PactV3({
  consumer: 'splitto-frontend',
  provider: 'splitto-api',
  pactDir: join(__dirname, '..', '..', 'pacts'),
  logLevel: 'warn',
});

async function fetchBalances(baseUrl: string, groupId: string) {
  const response = await fetch(`${baseUrl}/api/groups/${groupId}/balances`);
  return {
    status: response.status,
    body: response.status === 200 ? await response.json() : null,
  };
}

describe('splitto-frontend consumer contract', () => {
  describe('GET /api/groups/:id/balances', () => {
    it('returns 200 with balances and settlements when the group exists', async () => {
      await provider
        .addInteraction({
          states: [{ description: 'group-1 a 3 membres et 2 dépenses' }],
          uponReceiving: 'a request for balances of an existing group',
          withRequest: {
            method: 'GET',
            path: '/api/groups/group-1/balances',
          },
          willRespondWith: {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: {
              groupId: like('group-1'),
              balances: like({ 'member-a': like(20) }),
              settlements: eachLike({
                from: like('member-b'),
                to: like('member-a'),
                amount: like(10),
              }),
            },
          },
        })
        .executeTest(async (mockProvider) => {
          const result = await fetchBalances(mockProvider.url, 'group-1');
          expect(result.status).toBe(200);
          expect(result.body).toHaveProperty('groupId');
          expect(result.body).toHaveProperty('balances');
          expect(result.body).toHaveProperty('settlements');
        });
    });

    it('returns 404 when the group does not exist', async () => {
      await provider
        .addInteraction({
          states: [{ description: 'aucun groupe inexistant' }],
          uponReceiving: 'a request for balances of a non-existent group',
          withRequest: {
            method: 'GET',
            path: '/api/groups/inexistant/balances',
          },
          willRespondWith: {
            status: 404,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: {
              error: like('Group not found'),
            },
          },
        })
        .executeTest(async (mockProvider) => {
          const result = await fetchBalances(mockProvider.url, 'inexistant');
          expect(result.status).toBe(404);
        });
    });
  });
});
