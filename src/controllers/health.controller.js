import { getDatabaseStatus } from '../config/db.js';
import { HTTP_STATUS } from '../constants/index.js';

// Health check: dice si la API está viva y lista para atender.
// Solo informa datos no sensibles: nada de URIs, claves, versiones ni rutas del servidor.
export const createHealthController = (appConfig) => ({
  check(req, res) {
    const database = getDatabaseStatus();
    const healthy = database === 'connected';

    res.status(healthy ? HTTP_STATUS.OK : HTTP_STATUS.SERVICE_UNAVAILABLE).json({
      status: healthy ? 'ok' : 'degraded',
      service: 'ShipNow API',
      environment: appConfig.nodeEnv,
      uptime: Math.floor(process.uptime()), // segundos desde que arrancó el proceso
      timestamp: new Date().toISOString(),
      database
    });
  }
});
