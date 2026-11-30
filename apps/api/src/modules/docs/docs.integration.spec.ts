import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import SwaggerParser from '@apidevtools/swagger-parser';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AllExceptionsFilter } from '../../common/filters/http-exception.filter';

describe('API Documentation and OpenAPI Specification Tests', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('1. GET /openapi.json', () => {
    it('should return a valid OpenAPI 3.0 specification document', async () => {
      const res = await request(app.getHttpServer()).get('/openapi.json').expect(200);

      expect(res.headers['content-type']).toContain('application/json');
      expect(res.body.openapi).toBe('3.0.3');
      expect(res.body.info.title).toBe('Nyx Financial Infrastructure API');
      expect(res.body.components.securitySchemes.bearerAuth).toBeDefined();

      const validated = await SwaggerParser.validate(res.body);
      expect(validated).toBeDefined();
    });

    it('should cover every registered controller route in the application', async () => {
      const res = await request(app.getHttpServer()).get('/openapi.json').expect(200);

      const server = app.getHttpAdapter().getInstance();
      const router = server.router || server._router;
      const registeredRoutes: Array<{ method: string; path: string }> = [];

      for (const layer of router.stack) {
        if (layer.route && layer.route.path !== '/{*splat}') {
          const openApiPath = layer.route.path.replace(
            /:([a-zA-Z0-9_]+)/g,
            (_m: string, p: string) => `{${p}}`,
          );
          for (const method of Object.keys(layer.route.methods)) {
            registeredRoutes.push({ method: method.toLowerCase(), path: openApiPath });
          }
        }
      }

      expect(registeredRoutes.length).toBeGreaterThan(0);

      const missing: string[] = [];
      for (const route of registeredRoutes) {
        if (!res.body.paths[route.path] || !res.body.paths[route.path][route.method]) {
          missing.push(`${route.method.toUpperCase()} ${route.path}`);
        }
      }

      expect(missing).toEqual([]);
    });
  });

  describe('2. GET /docs', () => {
    it('should serve the Swagger UI interface with 200 OK', async () => {
      const res = await request(app.getHttpServer()).get('/docs').expect(200);

      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('swagger-ui');
    });
  });
});
