import multer from 'multer';
import { uploader } from '../config/upload.config.js';
import {
  AppError,
  FileTooLargeError,
  UnexpectedFileFieldError,
  RequestValidationError,
  FileSaveError
} from '../errors/customErrors.js';

// 5. Manejo de errores de carga: traduce los errores de Multer a los
//    errores del diccionario, así responden con el mismo formato que el resto de la API.
const toUploadError = (error, expectedField) => {
  if (error instanceof AppError) return error; // por ejemplo, el tipo no permitido del fileFilter

  if (error instanceof multer.MulterError) {
    switch (error.code) {
      case 'LIMIT_FILE_SIZE':
        return new FileTooLargeError();
      case 'LIMIT_UNEXPECTED_FILE':
      case 'LIMIT_FILE_COUNT':
        return new UnexpectedFileFieldError(expectedField, error.field ?? expectedField);
      default:
        return new RequestValidationError(`La solicitud multipart/form-data no es válida: ${error.message}`);
    }
  }

  // Errores del sistema de archivos (sin permisos, disco lleno...): problema del servidor
  if (error.syscall) return new FileSaveError(error);

  // El resto son cuerpos multipart mal armados (por ejemplo, cortados a la mitad)
  return new RequestValidationError('El cuerpo multipart/form-data está mal formado');
};

// Middleware para recibir un único archivo en el campo indicado.
// Uso en el router: router.post('/:id/documents', uploadFile('document'), controller.metodo)
// Si todo sale bien, el archivo queda en req.file y los campos de texto en req.body.
export const uploadFile = (fieldName) => {
  const receive = uploader.single(fieldName);

  return (req, res, next) => {
    receive(req, res, (error) => {
      if (error) return next(toUploadError(error, fieldName));
      return next();
    });
  };
};
