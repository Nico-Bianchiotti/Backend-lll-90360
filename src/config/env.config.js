import dotenv from 'dotenv';
import { LOG_LEVELS } from './logger.js';

// Único archivo que lee process.env. Valida todo al arrancar: si falta una variable
// crítica o tiene un valor inválido, la app no arranca y explica qué corregir.

// Cada entorno tiene su archivo: en testing se usa .env.test (separado del de desarrollo).
// En producción (por ejemplo, en Docker) las variables llegan del sistema o de --env-file;
// dotenv no pisa variables que ya existan en el sistema.
const ENV_FILE = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: ENV_FILE, quiet: true });

const VALID_ENVIRONMENTS = ['development', 'production', 'test'];

// Obligatorias en todos los entornos
const REQUIRED_VARS = ['PORT', 'MONGODB_URI', 'NODE_ENV', 'SHIPPING_API_KEY'];
// Obligatorias además en producción (en desarrollo y testing el envío se simula)
const REQUIRED_IN_PRODUCTION = ['SHIPPING_API_URL'];

const read = (name) => process.env[name]?.trim() || undefined;

const fail = (message) => {
  throw new Error(`Configuración inválida: ${message}`);
};

const missing = REQUIRED_VARS.filter((name) => !read(name));
if (read('NODE_ENV') === 'production') {
  missing.push(...REQUIRED_IN_PRODUCTION.filter((name) => !read(name)));
}
if (missing.length > 0) {
  fail(
    `faltan las variables de entorno ${missing.join(', ')}. ` +
    'Revisá tu archivo .env (podés copiar .env.example como base).'
  );
}

const nodeEnv = read('NODE_ENV');
if (!VALID_ENVIRONMENTS.includes(nodeEnv)) {
  fail(`NODE_ENV debe ser uno de ${VALID_ENVIRONMENTS.join(', ')} (valor actual: "${nodeEnv}").`);
}

const port = Number(read('PORT'));
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  fail(`PORT debe ser un número entero entre 1 y 65535 (valor actual: "${read('PORT')}").`);
}

const mongoUri = read('MONGODB_URI');
if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
  fail('MONGODB_URI debe empezar con "mongodb://" o "mongodb+srv://".');
}

// ---------- Opcionales ----------

// Nivel mínimo de logs. Si no se define, depende del entorno (ver src/config/logger.js).
const logLevel = read('LOG_LEVEL')?.toLowerCase();
if (logLevel && !(logLevel in LOG_LEVELS)) {
  fail(`LOG_LEVEL debe ser uno de ${Object.keys(LOG_LEVELS).join(', ')} (valor actual: "${logLevel}").`);
}

// URL del servicio externo de envíos (obligatoria en producción)
const shippingApiUrl = read('SHIPPING_API_URL');
if (shippingApiUrl && !/^https?:\/\/\S+$/.test(shippingApiUrl)) {
  fail(`SHIPPING_API_URL debe ser una URL que empiece con http:// o https:// (valor actual: "${shippingApiUrl}").`);
}

// Orígenes permitidos por CORS, separados por coma. Si no se define, se permite cualquiera (*).
const corsOrigin = read('CORS_ORIGIN');
const corsOrigins = corsOrigin && corsOrigin !== '*'
  ? corsOrigin.split(',').map((origin) => origin.trim()).filter(Boolean)
  : '*';

// Swagger UI en /api/docs. Activo por defecto; SWAGGER_ENABLED=false lo apaga.
const swaggerFlag = read('SWAGGER_ENABLED')?.toLowerCase() ?? 'true';
if (!['true', 'false'].includes(swaggerFlag)) {
  fail(`SWAGGER_ENABLED debe ser "true" o "false" (valor actual: "${swaggerFlag}").`);
}

// Carpeta donde se guardan los archivos subidos.
// En testing se usa una carpeta aparte para no mezclar archivos de prueba con los reales.
const DEFAULT_UPLOADS_DIR = nodeEnv === 'test' ? 'uploads-test' : 'uploads';
const uploadsDir = (read('UPLOADS_DIR') || DEFAULT_UPLOADS_DIR).replace(/\\/g, '/');

export const config = Object.freeze({
  port,
  mongoUri,
  nodeEnv,
  isProduction: nodeEnv === 'production',
  shippingApiKey: read('SHIPPING_API_KEY'),
  shippingApiUrl,
  logLevel,
  corsOrigins,
  swaggerEnabled: swaggerFlag === 'true',
  uploadsDir
});
