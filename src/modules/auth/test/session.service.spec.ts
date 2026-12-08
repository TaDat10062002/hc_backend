import { ConfigService } from '@nestjs/config';
import express from 'express';
import request from 'supertest';
import type { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { SessionService } from '../services/session.service.js';

describe('rolling sessions', () => {
  it('renews the cookie and Redis TTL on different APIs without modifying the session', async () => {
    const sessions = new Map<string, string>();
    const client = {
      get: vi.fn(async (key: string) => sessions.get(key) ?? null),
      set: vi.fn(async (key: string, value: string) => {
        sessions.set(key, value);
      }),
      expire: vi.fn(async (_key: string, _ttl: number) => true),
      del: vi.fn(async (keys: string[]) => {
        for (const key of keys) sessions.delete(key);
      }),
    };
    const config = {
      get: (key: string) =>
        key === 'SESSION_SECRET' ? 'test-secret' : undefined,
    };
    const service = new SessionService(
      config as ConfigService,
      { client } as unknown as RedisService,
    );
    const app = express();
    app.use(service.middleware);
    app.post('/login', (req, res) => {
      req.session.userId = 'user-1';
      res.sendStatus(200);
    });
    app.get(['/api/one', '/api/two'], (req, res) => {
      res.sendStatus(req.session.userId ? 200 : 401);
    });
    app.post('/logout', (req, res, next) => {
      req.session.destroy((error) =>
        error ? next(error) : res.sendStatus(200),
      );
    });

    const agent = request.agent(app);
    await agent.post('/login').expect(200);
    const sessionKey = [...sessions.keys()][0];
    for (const path of ['/api/one', '/api/two']) {
      const response = await agent.get(path).expect(200);
      const cookie = String(response.headers['set-cookie']);
      const expires = /Expires=([^;]+)/i.exec(cookie)?.[1];
      expect(expires).toBeDefined();
      expect(new Date(expires!).getTime() - Date.now()).toBeGreaterThan(
        604_790_000,
      );
      expect(client.expire).toHaveBeenLastCalledWith(
        sessionKey,
        expect.any(Number),
      );
      expect(client.expire.mock.lastCall?.[1]).toBeGreaterThan(604790);
      expect(client.expire.mock.lastCall?.[1]).toBeLessThanOrEqual(604800);
    }
    expect(client.expire).toHaveBeenCalledTimes(2);
    await agent.post('/logout').expect(200);
    expect(sessions.has(sessionKey)).toBe(false);
    await agent.get('/api/one').expect(401);
    expect(client.expire).toHaveBeenCalledTimes(2);
  });
});
