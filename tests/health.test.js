import { expect } from 'chai';
import mongoose from 'mongoose';
import { api } from './helpers/api.js';
import { config } from '../src/config/env.config.js';
import { connectDB } from '../src/config/db.js';

describe('Health check - /api/health', () => {
  it('responde 200 con el estado, el entorno, el uptime, la fecha y la conexión a la base', async () => {
    const res = await api.get('/api/health');

    expect(res.status).to.equal(200);
    expect(res.body).to.have.all.keys('status', 'service', 'environment', 'uptime', 'timestamp', 'database');
    expect(res.body).to.include({ status: 'ok', service: 'ShipNow API', environment: 'test', database: 'connected' });
    expect(res.body.uptime).to.be.a('number').and.to.be.at.least(0);
    expect(new Date(res.body.timestamp).toISOString()).to.equal(res.body.timestamp);
  });

  it('no expone información sensible (URI de la base, claves ni rutas del servidor)', async () => {
    const res = await api.get('/api/health');
    const body = JSON.stringify(res.body);

    expect(body).to.not.include(config.mongoUri);
    expect(body).to.not.include('mongodb');
    expect(body).to.not.include(config.shippingApiKey);
    expect(body).to.not.include(process.cwd().replace(/\\/g, '\\\\'));
  });

  it('responde 503 "degraded" si la base de datos no está conectada', async () => {
    await mongoose.connection.close();
    try {
      const res = await api.get('/api/health');

      expect(res.status).to.equal(503);
      expect(res.body).to.include({ status: 'degraded', database: 'disconnected' });
    } finally {
      await connectDB(config.mongoUri); // se reconecta para el resto de la suite
    }
  });
});
