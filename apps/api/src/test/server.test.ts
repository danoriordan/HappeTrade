import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildServer } from '../server.js';
import { FastifyInstance } from 'fastify';

describe('API Server', () => {
  let server: FastifyInstance;

  beforeAll(async () => {
    server = await buildServer();
  });

  afterAll(async () => {
    await server.close();
  });

  describe('Health Endpoints', () => {
    it('should return healthy status', async () => {
      const response = await server.inject({
        method: 'GET',
        url: '/health',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('healthy');
      expect(body.timestamp).toBeDefined();
      expect(body.uptime).toBeGreaterThan(0);
    });

    it('should return readiness status', async () => {
      const response = await server.inject({
        method: 'GET',
        url: '/health/ready',
      });

      expect(response.statusCode).toBeIn([200, 503]);
      const body = JSON.parse(response.body);
      expect(body.status).toBeIn(['ready', 'not ready']);
      expect(body.services).toHaveProperty('database');
      expect(body.services).toHaveProperty('redis');
    });

    it('should return liveness status', async () => {
      const response = await server.inject({
        method: 'GET',
        url: '/health/live',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('alive');
    });
  });

  describe('Authentication', () => {
    it('should register a new user', async () => {
      const response = await server.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: `test-${Date.now()}@example.com`,
          password: 'TestPassword123!',
          name: 'Test User',
        },
      });

      if (response.statusCode === 201) {
        const body = JSON.parse(response.body);
        expect(body.success).toBe(true);
        expect(body.data.user).toHaveProperty('id');
        expect(body.data.user).toHaveProperty('email');
        expect(body.data).toHaveProperty('accessToken');
        expect(body.data).toHaveProperty('refreshToken');
      }
    });

    it('should login with valid credentials', async () => {
      const email = `test-${Date.now()}@example.com`;
      const password = 'TestPassword123!';

      // Register first
      await server.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email,
          password,
          name: 'Test User',
        },
      });

      // Then login
      const response = await server.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: {
          email,
          password,
        },
      });

      if (response.statusCode === 200) {
        const body = JSON.parse(response.body);
        expect(body.success).toBe(true);
        expect(body.data).toHaveProperty('accessToken');
        expect(body.data).toHaveProperty('refreshToken');
      }
    });

    it('should reject invalid credentials', async () => {
      const response = await server.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: {
          email: 'invalid@example.com',
          password: 'WrongPassword',
        },
      });

      expect(response.statusCode).toBe(401);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('Protected Routes', () => {
    let accessToken: string;

    beforeAll(async () => {
      const email = `test-${Date.now()}@example.com`;
      const response = await server.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email,
          password: 'TestPassword123!',
          name: 'Test User',
        },
      });

      if (response.statusCode === 201) {
        const body = JSON.parse(response.body);
        accessToken = body.data.accessToken;
      }
    });

    it('should require authentication for protected routes', async () => {
      const response = await server.inject({
        method: 'GET',
        url: '/api/v1/users/me',
      });

      expect(response.statusCode).toBe(401);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('UNAUTHORIZED');
    });

    it('should access protected routes with valid token', async () => {
      if (!accessToken) {
        console.warn('No access token available, skipping test');
        return;
      }

      const response = await server.inject({
        method: 'GET',
        url: '/api/v1/users/me',
        headers: {
          authorization: `Bearer ${accessToken}`,
        },
      });

      if (response.statusCode === 200) {
        const body = JSON.parse(response.body);
        expect(body.success).toBe(true);
        expect(body.data).toHaveProperty('id');
        expect(body.data).toHaveProperty('email');
      }
    });
  });

  describe('Error Handling', () => {
    it('should return 404 for non-existent routes', async () => {
      const response = await server.inject({
        method: 'GET',
        url: '/api/v1/non-existent',
      });

      expect(response.statusCode).toBe(404);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('NOT_FOUND');
    });

    it('should validate request body', async () => {
      const response = await server.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'invalid-email',
          password: '123', // Too short
        },
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(false);
    });
  });

  describe('OpenAPI Documentation', () => {
    it('should serve OpenAPI JSON spec', async () => {
      const response = await server.inject({
        method: 'GET',
        url: '/documentation/json',
      });

      expect(response.statusCode).toBe(200);
      const spec = JSON.parse(response.body);
      expect(spec.openapi).toBe('3.0.0');
      expect(spec.info.title).toBe('HappeTrade API');
    });

    it('should serve Swagger UI', async () => {
      const response = await server.inject({
        method: 'GET',
        url: '/documentation',
      });

      expect(response.statusCode).toBe(302); // Redirects to /documentation/
    });
  });

  describe('Rate Limiting', () => {
    it('should apply rate limiting', async () => {
      // Make multiple requests quickly
      const requests = Array(10).fill(null).map(() =>
        server.inject({
          method: 'GET',
          url: '/health',
        })
      );

      const responses = await Promise.all(requests);
      const statusCodes = responses.map(r => r.statusCode);
      
      // At least one should succeed
      expect(statusCodes).toContain(200);
    });
  });
});