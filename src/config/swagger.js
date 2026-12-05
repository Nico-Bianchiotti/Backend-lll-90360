import path from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerJSDoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { logger } from './logger.js';

// Configuración de Swagger / OpenAPI.
// Acá solo vive la configuración: la documentación de cada módulo está en
// src/docs/*.yaml y la lógica de las rutas no se toca.

const DOCS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');

export const DOCS_ROUTE = '/api/docs';

const definition = {
  openapi: '3.0.3',
  info: {
    title: 'ShipNow API',
    version: '1.0.0',
    description: [
      'API de logística de **ShipNow**: gestiona usuarios (clientes y repartidores), productos, pedidos y entregas.',
      '',
      '**Propósito de esta documentación:** consultar y probar los endpoints desde el navegador, con sus parámetros, bodies, respuestas y errores reales.',
      '',
      '- Todas las respuestas exitosas tienen la forma `{ status: "success", payload }`.',
      '- Todos los errores salen del middleware global con la forma `{ status: "error", statusCode, error, message }`, donde `error` es un código fijo del diccionario de errores.',
      '- La API no usa autenticación: ningún endpoint requiere token.',
      '- Los listados (`GET /api/users`, `/api/orders`, `/api/deliveries`, `/api/products`) están paginados: `?page=1&limit=10` (máximo 50 por página).',
      '- Los endpoints de **Mocks** y **Logger** son internos: solo existen fuera de producción (`NODE_ENV` distinto de `production`).'
    ].join('\n')
  },
  // URL relativa: "Try it out" usa el mismo host y puerto desde el que se abrió Swagger
  // (sirve igual en local, en Docker con otro puerto publicado o detrás de un dominio).
  servers: [
    { url: '/', description: 'Este mismo servidor' }
  ],
  tags: [
    { name: 'Users', description: 'Usuarios: clientes (`user`), repartidores (`courier`) y administradores (`admin`)' },
    { name: 'Products', description: 'Productos y cotización de envío' },
    { name: 'Orders', description: 'Pedidos de los clientes' },
    { name: 'Deliveries', description: 'Entregas: una por pedido, con su repartidor y código de seguimiento' },
    { name: 'Mocks', description: 'Datos simulados y carga de datos de prueba (solo fuera de producción)' },
    { name: 'Logger', description: 'Herramienta interna para validar el logger. No es una funcionalidad de negocio' },
    { name: 'Health', description: 'Estado del servidor' }
  ]
};

// swagger-jsdoc busca los archivos con un patrón (glob), que necesita barras "/".
// En Windows, path.join arma la ruta con "\\", así que se reemplazan.
const DOCS_PATTERN = path.join(DOCS_DIR, '*.yaml').replace(/\\/g, '/');

export const swaggerSpec = swaggerJSDoc({
  definition,
  apis: [DOCS_PATTERN]
});

// Endpoints internos: en producción no existen, así que tampoco se documentan
const INTERNAL_TAGS = Object.freeze(['Mocks', 'Logger']);
const INTERNAL_PATHS = Object.freeze(['/api/mocks', '/api/loggerTest']);

export const buildPublicSpec = (spec) => ({
  ...spec,
  info: {
    ...spec.info,
    description: spec.info.description.replace(/\n- Los endpoints de \*\*Mocks\*\*.*$/, '')
  },
  tags: spec.tags.filter((tag) => !INTERNAL_TAGS.includes(tag.name)),
  paths: Object.fromEntries(
    Object.entries(spec.paths ?? {}).filter(([route]) => !INTERNAL_PATHS.some((prefix) => route.startsWith(prefix)))
  ),
  // Schemas, parámetros y respuestas que solo usan los mocks (MockUser, MockQty, InvalidMockQuantity...)
  components: Object.fromEntries(
    Object.entries(spec.components ?? {}).map(([section, items]) => [
      section,
      Object.fromEntries(Object.entries(items).filter(([name]) => !name.includes('Mock')))
    ])
  )
});

// Monta Swagger UI y el JSON de la especificación en la app.
// includeInternal en false (producción) deja afuera Mocks y Logger.
export const setupSwagger = (app, { includeInternal = true } = {}) => {
  const spec = includeInternal ? swaggerSpec : buildPublicSpec(swaggerSpec);
  app.get(`${DOCS_ROUTE}.json`, (req, res) => res.json(spec));
  app.use(DOCS_ROUTE, swaggerUi.serveFiles(spec), swaggerUi.setup(spec, {
    customSiteTitle: 'ShipNow API - Documentación'
  }));
  const documentedPaths = Object.keys(spec.paths ?? {}).length;
  if (documentedPaths === 0) {
    logger.warning(`Swagger no encontró documentación de endpoints en ${DOCS_PATTERN}`);
  } else {
    logger.debug(`Documentación Swagger disponible en ${DOCS_ROUTE} (${documentedPaths} rutas documentadas)`);
  }
};
