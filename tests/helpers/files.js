// Archivos de prueba para los tests de carga. Se arman en memoria (Buffer),
// así no hace falta guardar archivos binarios en el repositorio.
import { readdir, rm, access } from 'node:fs/promises';
import { Writable } from 'node:stream';
import winston from 'winston';
import { config } from '../../src/config/env.config.js';
import { uploadsPath } from '../../src/config/upload.config.js';
import { logger } from '../../src/config/logger.js';
import { UPLOADS } from '../../src/constants/index.js';

// Cada formato empieza con su "firma" real, como un archivo verdadero
export const pdfFile = () => Buffer.from('%PDF-1.4\n% documento de prueba ShipNow\n%%EOF\n');
export const pngFile = () => Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('imagen de prueba')
]);
// Pasa el límite por 1 byte
export const oversizedPdfFile = () => Buffer.concat([pdfFile(), Buffer.alloc(UPLOADS.MAX_FILE_SIZE)]);

// Archivos que vuelven a la carpeta tmp sin procesar (debería quedar vacía)
export const filesIn = async (folder) => {
  try {
    return await readdir(uploadsPath(folder));
  } catch {
    return [];
  }
};

export const fileExists = async (filePath) => {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
};

// Borra la carpeta de uploads de testing al terminar.
// Protección: solo si su nombre contiene "test", para no tocar archivos reales.
export const removeTestUploads = async () => {
  if (!/test/i.test(config.uploadsDir)) {
    throw new Error(`Por seguridad, los tests solo borran una carpeta de uploads cuyo nombre contenga "test" (actual: "${config.uploadsDir}")`);
  }
  await rm(config.uploadsDir, { recursive: true, force: true });
};

// Captura lo que se registra en el logger mientras dura una función
export const captureLogs = async (fn) => {
  const entries = [];
  const stream = new Writable({
    objectMode: true,
    write(info, encoding, callback) {
      entries.push(info);
      callback();
    }
  });
  const transport = new winston.transports.Stream({ stream, level: 'debug' });
  logger.add(transport);
  try {
    await fn();
  } finally {
    logger.remove(transport);
  }
  return entries;
};
