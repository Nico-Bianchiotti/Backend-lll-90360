import mongoose from 'mongoose';
import { logger } from './logger.js';

// Eventos de la conexión: permiten ver en el log si la base se cae o vuelve.
// Se registran después de la primera conexión exitosa.
const watchConnection = () => {
  mongoose.connection.on('disconnected', () => {
    logger.warning('Se perdió la conexión con MongoDB');
  });
  mongoose.connection.on('reconnected', () => {
    logger.info('Conexión con MongoDB restablecida');
  });
};

export const connectDB = async (mongoUri) => {
  logger.debug('Conectando a MongoDB...');
  // Si la base no responde, las operaciones fallan a los 10 s (por defecto son 30 s)
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
  logger.info('Conexión a MongoDB establecida', { database: mongoose.connection.name });
  watchConnection();
};

// Estado de la conexión, para el health check (sin exponer la URI ni datos del servidor)
const CONNECTION_STATES = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting'
});

export const getDatabaseStatus = () => CONNECTION_STATES[mongoose.connection.readyState] ?? 'disconnected';

// Cierra la conexión al apagar el servidor
export const disconnectDB = async () => {
  // Es un cierre buscado: se quitan los avisos de "se perdió la conexión"
  mongoose.connection.removeAllListeners('disconnected');
  mongoose.connection.removeAllListeners('reconnected');
  await mongoose.connection.close();
  logger.info('Conexión a MongoDB cerrada');
};
