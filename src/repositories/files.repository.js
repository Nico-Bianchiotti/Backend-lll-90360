import { mkdir, rename, rm, open } from 'node:fs/promises';
import path from 'node:path';
import { uploadsPath } from '../config/upload.config.js';

// Acceso al disco donde se guardan los archivos subidos.
// Es el único lugar que toca el sistema de archivos: si mañana los archivos
// pasan a un servicio externo (S3, Cloudinary...), solo cambia este repositorio.
// Las rutas se manejan siempre con "/" para que se guarden igual en Windows y en Linux.

class FilesRepository {
  // Mueve un archivo a una subcarpeta de uploads y devuelve su nueva ruta
  async moveTo(currentPath, folder, fileName) {
    const targetDir = uploadsPath(folder);
    await mkdir(targetDir, { recursive: true });
    const targetPath = path.posix.join(targetDir, fileName);
    await rename(currentPath, targetPath);
    return targetPath;
  }

  // Lee los primeros bytes del archivo (para verificar su formato real)
  async readHeader(filePath, length = 8) {
    const handle = await open(filePath, 'r');
    try {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, 0);
      return buffer.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  }

  // Borra un archivo; si ya no existe, no hace nada
  async remove(filePath) {
    if (!filePath) return;
    await rm(filePath, { force: true });
  }
}

export default new FilesRepository();
