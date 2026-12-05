export const USER_ROLES = Object.freeze({
  ADMIN: 'admin',
  USER: 'user',
  COURIER: 'courier'
});

export const PRODUCT_STATUS = Object.freeze({
  AVAILABLE: 'available',
  OUT_OF_STOCK: 'out_of_stock'
});

export const ORDER_STATUS = Object.freeze({
  CREATED: 'created',
  ASSIGNED: 'assigned',
  PICKED_UP: 'picked_up',
  IN_TRANSIT: 'in_transit',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled'
});

export const ORDER_PRIORITY = Object.freeze({
  LOW: 'low',
  NORMAL: 'normal',
  HIGH: 'high',
  URGENT: 'urgent'
});

export const DELIVERY_STATUS = Object.freeze({
  PENDING: 'pending',
  ASSIGNED: 'assigned',
  IN_TRANSIT: 'in_transit',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled'
});

export const SHIPPING_RATES = Object.freeze({
  DEVELOPMENT_FLAT_RATE: 10,
  PRODUCTION_BASE_COST: 50,
  INSURANCE_RATE: 0.01
});

// Parámetros del módulo de mocking
export const MOCKS = Object.freeze({
  DEFAULT_QTY: 5,
  MAX_QTY: 100,
  EMAIL_DOMAIN: 'shipnow-mock.test',
  DEFAULT_PASSWORD: 'mock1234',
  SCENARIO_DEFAULTS: Object.freeze({ users: 5, couriers: 2, orders: 10 })
});

// ---------- Carga de archivos ----------

// Tipos de documento que puede tener un usuario
export const USER_DOCUMENT_TYPES = Object.freeze({
  IDENTITY: 'identity',
  DRIVER_LICENSE: 'driver_license',
  PROOF_OF_ADDRESS: 'proof_of_address'
});

// Tipos de comprobante que se pueden asociar a una entrega
export const PROOF_TYPES = Object.freeze({
  DELIVERY_RECEIPT: 'delivery_receipt',
  RECIPIENT_SIGNATURE: 'recipient_signature',
  PACKAGE_PHOTO: 'package_photo'
});

const MAX_FILE_SIZE_MB = 5;

export const UPLOADS = Object.freeze({
  MAX_FILE_SIZE_MB,
  MAX_FILE_SIZE: MAX_FILE_SIZE_MB * 1024 * 1024,
  // Tipo MIME permitido → extensiones aceptadas para ese tipo
  ALLOWED_FILES: Object.freeze({
    'application/pdf': Object.freeze(['.pdf']),
    'image/jpeg': Object.freeze(['.jpg', '.jpeg']),
    'image/png': Object.freeze(['.png'])
  }),
  // Nombre del campo multipart en el que se espera el archivo
  FIELDS: Object.freeze({
    USER_DOCUMENT: 'document',
    DELIVERY_PROOF: 'proof'
  }),
  // Subcarpetas dentro de la carpeta de uploads
  FOLDERS: Object.freeze({
    TMP: 'tmp',
    USER_DOCUMENTS: 'users/documents',
    USER_LICENSES: 'users/licenses',
    DELIVERY_PROOFS: 'deliveries/proofs'
  }),
  // Al arrancar se borran de tmp los archivos más viejos que esto (cargas que quedaron a medias)
  TMP_MAX_AGE_MINUTES: 60
});

// ---------- Listados ----------

// Paginación de los endpoints que devuelven listas (?page=1&limit=10).
// Ningún listado devuelve más de MAX_LIMIT documentos por página.
export const PAGINATION = Object.freeze({
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 10,
  MAX_LIMIT: 50
});

export const HTTP_STATUS = Object.freeze({
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503
});
