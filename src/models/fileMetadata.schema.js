import mongoose from 'mongoose';

// Metadatos de un archivo subido. En la base se guarda solo esta información;
// el archivo en sí queda en la carpeta de uploads del servidor (ver "path").
// Lo usan los documentos de usuario y los comprobantes de entrega.
export const createFileMetadataSchema = (documentTypes) => new mongoose.Schema({
  originalName: { type: String, required: true, trim: true },
  fileName: { type: String, required: true },
  path: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true, min: 0 },
  documentType: { type: String, enum: Object.values(documentTypes), required: true },
  uploadedAt: { type: Date, default: Date.now }
});
