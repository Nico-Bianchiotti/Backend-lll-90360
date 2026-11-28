import { mkdirSync, mkdir } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import multer from 'multer';
import { config } from './env.config.js';
import { logger } from './logger.js';
import { UPLOADS } from '../constants/index.js';
import { InvalidFileTypeError } from '../errors/customErrors.js';

// Configuración centralizada de Multer (carga de archivos).
// Acá se define todo: dónde se guardan los archivos, cómo se nombran,
// qué tipos se aceptan y el tamaño máximo. Los routers solo usan el
// middleware uploadFile(campo), nunca configuran Multer directamente.

export const UPLOADS_DIR = config.uploadsDir;

// Ruta (con "/") de una subcarpeta de uploads, por ejemplo "uploads/users/documents"
export const uploadsPath = (folder) => path.posix.join(UPLOADS_DIR, folder);

// Estructura de carpetas:
//   uploads/tmp                 archivos recién recibidos, todavía sin validar
//   uploads/users/documents     documentos de usuarios (DNI, comprobante de domicilio)
//   uploads/users/licenses      licencias de conducir
//   uploads/deliveries/proofs   comprobantes de entrega
// Se crean al arrancar; si alguna se borra, se vuelve a crear al recibir un archivo.
export const ensureUploadFolders = () => {
  Object.values(UPLOADS.FOLDERS).forEach((folder) => {
    mkdirSync(uploadsPath(folder), { recursive: true });
  });
};

ensureUploadFolders();

// 1. Dónde se guarda: primero en tmp. El service lo mueve a su carpeta final
//    recién cuando la entidad existe y los datos son válidos, así nunca queda
//    un archivo "suelto" en una carpeta definitiva sin estar asociado a nada.
const destination = (req, file, cb) => {
  const tmpDir = uploadsPath(UPLOADS.FOLDERS.TMP);
  mkdir(tmpDir, { recursive: true }, (error) => cb(error, tmpDir));
};

// 2. Cómo se nombra: <id de la entidad>-<fecha>-<aleatorio>.<extensión>
//    Nunca se usa el nombre original (puede repetirse o traer caracteres peligrosos);
//    el nombre original se guarda solo como metadato.
const filename = (req, file, cb) => {
  const extension = path.extname(file.originalname).toLowerCase();
  const prefix = req.params.id ?? file.fieldname;
  cb(null, `${prefix}-${Date.now()}-${randomBytes(4).toString('hex')}${extension}`);
};

// 3. Qué tipos se aceptan: el tipo MIME tiene que estar permitido
//    y la extensión tiene que corresponder a ese tipo.
export const isAllowedFile = (mimeType, originalName) => {
  const extensions = UPLOADS.ALLOWED_FILES[mimeType];
  return Boolean(extensions) && extensions.includes(path.extname(originalName).toLowerCase());
};

const fileFilter = (req, file, cb) => {
  if (isAllowedFile(file.mimetype, file.originalname)) {
    return cb(null, true);
  }
  logger.warning('Intento de subir un tipo de archivo no permitido', {
    route: `${req.method} ${req.originalUrl}`,
    field: file.fieldname,
    originalName: file.originalname,
    mimeType: file.mimetype
  });
  return cb(new InvalidFileTypeError(file.originalname, file.mimetype));
};

// 4. Límites: tamaño máximo y un solo archivo por solicitud
const limits = Object.freeze({
  fileSize: UPLOADS.MAX_FILE_SIZE,
  files: 1,
  fields: 10
});

export const uploader = multer({
  storage: multer.diskStorage({ destination, filename }),
  fileFilter,
  limits,
  defParamCharset: 'utf8' // respeta tildes y eñes en el nombre original
});
