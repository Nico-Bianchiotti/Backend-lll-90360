import winston from 'winston';
import 'winston-daily-rotate-file';

// Logger centralizado de ShipNow (Winston).
// Todos los archivos importan este mismo logger: la configuración vive solo acá.

// Niveles personalizados: cuanto más bajo el número, más grave.
// Un transporte con nivel "info" registra info, warning, error y fatal.
export const LOG_LEVELS = Object.freeze({
  fatal: 0,
  error: 1,
  warning: 2,
  info: 3,
  http: 4,
  debug: 5
});

winston.addColors({
  fatal: 'bold white redBG',
  error: 'red',
  warning: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'blue'
});

// Nivel mínimo que se muestra según el entorno
const LEVEL_BY_ENVIRONMENT = Object.freeze({
  development: 'debug',
  test: 'warning',
  production: 'info'
});

// Carpeta de los archivos de log según el entorno.
// Los tests escriben en su propia carpeta, así no se mezclan con los logs de desarrollo.
const LOGS_DIR = 'logs';
const LOGS_DIR_BY_ENVIRONMENT = Object.freeze({
  development: LOGS_DIR,
  test: 'logs-test',
  production: LOGS_DIR
});
const LEVEL = Symbol.for('level');
const LONGEST_LEVEL = Math.max(...Object.keys(LOG_LEVELS).map((name) => name.length));

// Formato: "2026-08-01 10:12:03 [info]    mensaje {"metadatos":"..."}"
// Si el log trae un stack (errores), se agrega en las líneas siguientes.
const lineFormat = winston.format.printf((info) => {
  const { timestamp, level, message, stack, ...meta } = info;
  const padding = ' '.repeat(LONGEST_LEVEL - info[LEVEL].length);
  const metaText = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
  const stackText = stack ? `\n${stack}` : '';
  return `${timestamp} [${level}]${padding} ${message}${metaText}${stackText}`;
});

const timestamp = winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' });

const consoleTransport = new winston.transports.Console({
  level: LEVEL_BY_ENVIRONMENT.development,
  format: winston.format.combine(timestamp, winston.format.colorize(), lineFormat)
});

// Archivos de log. Se crean recién cuando se conoce el entorno (en configureLogger),
// porque Winston crea el archivo del día apenas se arma el transporte.
const createFileTransports = (dirname, level) => ({
  // Solo error y fatal, un archivo por día, se conservan 14 días
  errors: new winston.transports.DailyRotateFile({
    level: 'error',
    dirname,
    filename: 'error-%DATE%.log',
    datePattern: 'YYYY-MM-DD',
    maxSize: '20m',
    maxFiles: '14d',
    format: winston.format.combine(timestamp, lineFormat)
  }),
  // Historial general (respeta el nivel del entorno), un archivo por día, se conservan 7 días
  combined: new winston.transports.DailyRotateFile({
    level,
    dirname,
    filename: 'combined-%DATE%.log',
    datePattern: 'YYYY-MM-DD',
    maxSize: '20m',
    maxFiles: '7d',
    format: winston.format.combine(timestamp, lineFormat)
  })
});

let fileTransports = null;
let logsDir = LOGS_DIR;

export const logger = winston.createLogger({
  levels: LOG_LEVELS,
  level: 'debug',
  transports: [consoleTransport]
});

// Activa los archivos de log en la carpeta indicada (una sola vez).
// server.js la llama sin parámetros si la configuración falla al arrancar,
// así el fatal queda registrado en logs/ aunque no se sepa el entorno.
export const enableFileLogs = (dirname = LOGS_DIR, level = LEVEL_BY_ENVIRONMENT.development) => {
  if (fileTransports) return;
  logsDir = dirname;
  fileTransports = createFileTransports(dirname, level);
  logger.add(fileTransports.errors);
  logger.add(fileTransports.combined);
};

// Ajusta el logger al entorno definido en la configuración (módulo 1).
// Se llama al arrancar, apenas se validan las variables de entorno.
// Hasta ese momento el logger usa los valores de desarrollo.
// Si se define LOG_LEVEL, ese nivel reemplaza al del entorno.
export const configureLogger = (config) => {
  const level = config.logLevel ?? LEVEL_BY_ENVIRONMENT[config.nodeEnv] ?? LEVEL_BY_ENVIRONMENT.production;
  consoleTransport.level = level;
  // En testing la consola queda en silencio para no mezclar logs con el reporte de Mocha
  // (los archivos siguen registrando, en logs-test/).
  consoleTransport.silent = config.nodeEnv === 'test';
  enableFileLogs(LOGS_DIR_BY_ENVIRONMENT[config.nodeEnv] ?? LOGS_DIR, level);
  logger.debug(`Logger configurado para el entorno "${config.nodeEnv}" (nivel mínimo: ${level})`);
};

export const getLoggerSettings = () => ({
  levels: Object.keys(LOG_LEVELS),
  consoleLevel: consoleTransport.level,
  files: {
    errors: `${logsDir}/error-AAAA-MM-DD.log (solo error y fatal, se conservan 14 días)`,
    combined: `${logsDir}/combined-AAAA-MM-DD.log (nivel ${fileTransports?.combined.level ?? LEVEL_BY_ENVIRONMENT.development} en adelante, se conservan 7 días)`
  }
});

// Espera a que los archivos terminen de escribirse antes de cerrar el proceso,
// para no perder el último log (por ejemplo, un fatal al arrancar).
export const exitAfterLogging = (code) => {
  const openFiles = fileTransports ? [fileTransports.errors, fileTransports.combined] : [];
  let pending = openFiles.length;

  // Por las dudas, si algo se traba, el proceso se cierra igual a los 3 segundos
  setTimeout(() => process.exit(code), 3000).unref();

  // Se deja pasar un instante para que los últimos logs lleguen a los archivos
  setTimeout(() => {
    if (pending === 0) process.exit(code);
    openFiles.forEach((transport) => {
      transport.once('finish', () => {
        pending -= 1;
        if (pending === 0) process.exit(code);
      });
      transport.close();
    });
  }, 100);
};
