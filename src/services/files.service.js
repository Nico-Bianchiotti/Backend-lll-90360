import filesRepository from '../repositories/files.repository.js';
import {
  FileRequiredError,
  FileContentMismatchError,
  InvalidDocumentTypeError,
  RequestValidationError,
  FileSaveError
} from '../errors/customErrors.js';
import { logger } from '../config/logger.js';
import { UPLOADS } from '../constants/index.js';

// Firma (primeros bytes) de cada formato permitido.
// El tipo MIME lo declara el cliente y se puede falsear; la firma muestra el formato real.
const FILE_SIGNATURES = Object.freeze({
  'application/pdf': [0x25, 0x50, 0x44, 0x46], // %PDF
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'image/jpeg': [0xff, 0xd8, 0xff]
});

// Reglas comunes a todas las cargas de archivos (documentos de usuario y comprobantes).
// Los services de usuarios y entregas lo usan para validar y guardar el archivo;
// cada uno decide en qué carpeta va y a qué entidad se asocia.
export class FilesService {
  constructor(repository) {
    this.repository = repository;
  }

  assertFilePresent(file, field) {
    if (!file) throw new FileRequiredError(field);
  }

  // Devuelve el tipo de documento validado. Si no se envía, usa el valor por defecto
  // (cuando existe) o responde que es obligatorio.
  resolveDocumentType(value, allowedTypes, defaultType) {
    const documentType = typeof value === 'string' ? value.trim() : value;

    if (documentType === undefined || documentType === '') {
      if (defaultType) return defaultType;
      throw new RequestValidationError(
        `Se debe indicar el tipo de documento (documentType). Valores permitidos: ${Object.values(allowedTypes).join(', ')}`
      );
    }
    if (!Object.values(allowedTypes).includes(documentType)) {
      throw new InvalidDocumentTypeError(documentType, allowedTypes);
    }
    return documentType;
  }

  // Verifica que el contenido real del archivo coincida con el tipo declarado
  // (por ejemplo, un .exe renombrado a .pdf se rechaza)
  async assertContentMatchesType(file) {
    const signature = FILE_SIGNATURES[file.mimetype];
    let header;
    try {
      header = await this.repository.readHeader(file.path, signature.length);
    } catch (error) {
      throw new FileSaveError(error);
    }

    const matches = signature.every((byte, index) => header[index] === byte);
    if (!matches) {
      logger.warning('Intento de subir un archivo cuyo contenido no coincide con su tipo', {
        originalName: file.originalname,
        mimeType: file.mimetype
      });
      throw new FileContentMismatchError(file.originalname);
    }
  }

  // Mueve el archivo de tmp a su carpeta definitiva y arma los metadatos que van a la base
  async store(file, folder) {
    try {
      const storedPath = await this.repository.moveTo(file.path, folder, file.filename);
      return {
        originalName: file.originalname,
        fileName: file.filename,
        path: storedPath,
        mimeType: file.mimetype,
        size: file.size
      };
    } catch (error) {
      throw new FileSaveError(error);
    }
  }

  // Se ejecuta al arrancar el servidor: crea las carpetas de uploads y borra de tmp
  // los archivos que quedaron de cargas interrumpidas (por ejemplo, si el servidor se cortó).
  // Todo es asíncrono para no bloquear el Event Loop.
  async prepareStorage() {
    await this.repository.ensureFolders(Object.values(UPLOADS.FOLDERS));
    const limit = new Date(Date.now() - UPLOADS.TMP_MAX_AGE_MINUTES * 60 * 1000);
    const removed = await this.repository.removeOlderThan(UPLOADS.FOLDERS.TMP, limit);
    if (removed > 0) {
      logger.info(`Se borraron ${removed} archivos temporales de cargas interrumpidas`);
    }
  }

  // Borra un archivo que no llegó a asociarse a ninguna entidad.
  // Si falla, solo se registra: no debe tapar el error original.
  async discard(filePath) {
    if (!filePath) return;
    try {
      await this.repository.remove(filePath);
    } catch (error) {
      logger.warning(`No se pudo borrar el archivo ${filePath}: ${error.message}`);
    }
  }
}

export default new FilesService(filesRepository);
