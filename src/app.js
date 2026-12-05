import express from 'express';
import cors from 'cors';
import compression from 'compression';
import usersRouter from './routes/users.router.js';
import productsRouter from './routes/products.router.js';
import ordersRouter from './routes/orders.router.js';
import deliveriesRouter from './routes/deliveries.router.js';
import mocksRouter from './routes/mocks.router.js';
import loggerTestRouter from './routes/loggerTest.router.js';
import { createHealthRouter } from './routes/health.router.js';
import { config } from './config/env.config.js';
import { setupSwagger } from './config/swagger.js';
import { RouteNotFoundError } from './errors/customErrors.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { httpLogger } from './middlewares/httpLogger.js';

// Tamaño máximo de un body JSON o de formulario. Los archivos van por Multer, con su propio límite (5 MB).
const BODY_LIMIT = '100kb';

// Arma la app de Express con la configuración recibida.
// Recibe la configuración por parámetro para poder probar en los tests cómo se comporta en producción.
export const createApp = (appConfig = config) => {
  const app = express();

  app.disable('x-powered-by'); // no anunciar que el servidor usa Express
  app.use(httpLogger);
  app.use(cors({ origin: appConfig.corsOrigins }));
  app.use(compression()); // comprime las respuestas grandes (por ejemplo, los listados y Swagger)
  app.use(express.json({ limit: BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: BODY_LIMIT }));

  app.use('/api/health', createHealthRouter(appConfig));

  // ---------- Endpoints internos ----------
  // Criterio (ver README, "Endpoints internos en producción"):
  // - Swagger: disponible en todos los entornos (documenta una API pública y no expone secretos);
  //   en producción no muestra los endpoints internos. Se puede apagar con SWAGGER_ENABLED=false.
  // - Mocks y loggerTest: solo en desarrollo y testing. En producción no existen (responden 404).
  if (appConfig.swaggerEnabled) {
    setupSwagger(app, { includeInternal: !appConfig.isProduction });
  }

  app.use('/api/users', usersRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/deliveries', deliveriesRouter);

  if (!appConfig.isProduction) {
    // Generan y borran datos de prueba: son una herramienta de desarrollo
    app.use('/api/mocks', mocksRouter);
    // Registra logs falsos de todos los niveles (incluido fatal): ensuciaría los logs reales
    app.use('/api/loggerTest', loggerTestRouter);
  }

  app.use((req, res, next) => {
    next(new RouteNotFoundError(req.method, req.originalUrl));
  });

  app.use(errorHandler);

  return app;
};

export default createApp();
