import { expect } from 'chai';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config/env.config.js';
import { expectError, expectSuccess } from './helpers/api.js';

// La app se arma con la configuración que recibe: así se prueba cómo se comporta
// en producción sin cambiar el entorno de la suite.
const productionApi = request(createApp({ ...config, nodeEnv: 'production', isProduction: true }));

describe('Endpoints internos en producción', () => {
  it('los mocks no existen en producción (404 ROUTE_NOT_FOUND)', async () => {
    expectError(await productionApi.get('/api/mocks/users'), 404, 'ROUTE_NOT_FOUND');
    expectError(await productionApi.post('/api/mocks/seed/scenario').send({}), 404, 'ROUTE_NOT_FOUND');
  });

  it('el endpoint de prueba del logger no existe en producción (404 ROUTE_NOT_FOUND)', async () => {
    expectError(await productionApi.get('/api/loggerTest'), 404, 'ROUTE_NOT_FOUND');
  });

  it('Swagger sigue disponible, pero sin documentar Mocks ni Logger', async () => {
    const res = await productionApi.get('/api/docs.json');

    expect(res.status).to.equal(200);
    const paths = Object.keys(res.body.paths);
    expect(paths).to.include.members(['/api/users', '/api/orders', '/api/deliveries', '/api/health']);
    expect(paths.some((route) => route.startsWith('/api/mocks') || route.startsWith('/api/loggerTest'))).to.equal(false);
    expect(res.body.tags.map((tag) => tag.name)).to.not.include.members(['Mocks', 'Logger']);
    expect(Object.keys(res.body.components.schemas).some((name) => name.includes('Mock'))).to.equal(false);
  });

  it('el health check y los endpoints principales responden con normalidad', async () => {
    const health = await productionApi.get('/api/health');
    expect(health.status).to.equal(200);
    expect(health.body.environment).to.equal('production');

    expectSuccess(await productionApi.get('/api/users'), 200);
  });

  it('con SWAGGER_ENABLED=false la documentación no se publica (404)', async () => {
    const noDocsApi = request(createApp({ ...config, nodeEnv: 'production', isProduction: true, swaggerEnabled: false }));

    expectError(await noDocsApi.get('/api/docs.json'), 404, 'ROUTE_NOT_FOUND');
    expectError(await noDocsApi.get('/api/docs/'), 404, 'ROUTE_NOT_FOUND');
  });
});
