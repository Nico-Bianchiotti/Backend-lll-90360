import { expect } from 'chai';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Validación de variables de entorno al arrancar.
// Cada caso corre en un proceso aparte, desde una carpeta temporal sin .env,
// con solo las variables que se le pasan.

const PROJECT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_CONFIG_URL = pathToFileURL(path.join(PROJECT_DIR, 'src/config/env.config.js')).href;
const SERVER_PATH = path.join(PROJECT_DIR, 'src/server.js');

const VALID_ENV = {
  NODE_ENV: 'production',
  PORT: '8080',
  MONGODB_URI: 'mongodb://localhost:27017/shipnow',
  SHIPPING_API_KEY: 'clave',
  SHIPPING_API_URL: 'https://api.envios-ejemplo.com/v1'
};

// Variables del sistema operativo que el proceso hijo necesita para funcionar
// (en Windows, Node necesita SystemRoot y TEMP además de PATH). No incluyen nada de la app.
const SYSTEM_VARS = ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE'];
const systemEnv = () => Object.fromEntries(
  SYSTEM_VARS.filter((name) => process.env[name] !== undefined).map((name) => [name, process.env[name]])
);

let workDir;

// Importa la configuración con estas variables y devuelve el error (o "ok")
const loadConfig = (env) => {
  const script = `import(${JSON.stringify(ENV_CONFIG_URL)}).then(() => console.log('ok')).catch((error) => console.log(error.message));`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: workDir,
    env: { ...systemEnv(), ...env },
    encoding: 'utf8'
  });
  return result.stdout.trim();
};

describe('Configuración por entorno - validación al arrancar', () => {
  before(() => {
    workDir = mkdtempSync(path.join(tmpdir(), 'shipnow-config-'));
  });
  after(() => rmSync(workDir, { recursive: true, force: true }));

  it('con todas las variables de producción, la configuración es válida', () => {
    expect(loadConfig(VALID_ENV)).to.equal('ok');
  });

  it('en producción exige SHIPPING_API_URL; también rechaza un LOG_LEVEL o un PORT inválidos', () => {
    const { SHIPPING_API_URL: omitted, ...withoutUrl } = VALID_ENV;
    expect(loadConfig(withoutUrl)).to.include('faltan las variables de entorno SHIPPING_API_URL');
    expect(loadConfig({ ...VALID_ENV, LOG_LEVEL: 'verbose' })).to.include('LOG_LEVEL debe ser uno de');
    expect(loadConfig({ ...VALID_ENV, PORT: 'ochenta' })).to.include('PORT debe ser un número entero');
  });

  it('si faltan variables críticas, el servidor no arranca: registra un fatal claro y sale con código 1', () => {
    const result = spawnSync(process.execPath, [SERVER_PATH], {
      cwd: workDir,
      env: { ...systemEnv(), NODE_ENV: 'development' },
      encoding: 'utf8',
      timeout: 10000
    });

    expect(result.status).to.equal(1);
    expect(result.stdout).to.include('El servidor no puede arrancar');
    expect(result.stdout).to.include('faltan las variables de entorno PORT, MONGODB_URI, SHIPPING_API_KEY');
  });
});
