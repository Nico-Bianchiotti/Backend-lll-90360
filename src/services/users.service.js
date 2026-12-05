import usersRepository from '../repositories/users.repository.js';
import { parsePagination, buildPagination, readQueryFilter } from '../utils/pagination.js';
import filesService from './files.service.js';
import {
  UserNotFoundError,
  EmailAlreadyRegisteredError,
  InvalidRoleError,
  AdminRoleNotAllowedError
} from '../errors/customErrors.js';
import { USER_ROLES, USER_DOCUMENT_TYPES, UPLOADS } from '../constants/index.js';
import { logger } from '../config/logger.js';

// Reglas de negocio de los usuarios. Recibe el repositorio y el servicio de archivos por constructor.

// La licencia de conducir va a su propia carpeta; el resto de los documentos, a users/documents
const folderForDocument = (documentType) => (
  documentType === USER_DOCUMENT_TYPES.DRIVER_LICENSE
    ? UPLOADS.FOLDERS.USER_LICENSES
    : UPLOADS.FOLDERS.USER_DOCUMENTS
);

export class UsersService {
  constructor(repository, files) {
    this.repository = repository;
    this.files = files;
  }

  // Regla: el rol tiene que existir, y desde la API pública
  // no se pueden crear ni ascender administradores.
  assertValidRole(role) {
    if (role === undefined) return;
    if (!Object.values(USER_ROLES).includes(role)) {
      throw new InvalidRoleError(role);
    }
    if (role === USER_ROLES.ADMIN) {
      throw new AdminRoleNotAllowedError();
    }
  }

  // Listado paginado (?page, ?limit) con filtro opcional por rol (?role=courier)
  async getAll(query = {}) {
    const pagination = parsePagination(query);
    const role = readQueryFilter(query, 'role');
    if (role !== undefined && !Object.values(USER_ROLES).includes(role)) {
      throw new InvalidRoleError(role);
    }
    const { docs, totalDocs } = await this.repository.paginate({ role }, pagination);
    return { docs, pagination: buildPagination(pagination, totalDocs) };
  }

  async getById(id) {
    const user = await this.repository.findById(id);
    if (!user) {
      throw new UserNotFoundError();
    }
    return user;
  }

  async create(data) {
    this.assertValidRole(data.role);

    if (data.email && await this.repository.existsByEmail(data.email)) {
      throw new EmailAlreadyRegisteredError();
    }

    const user = await this.repository.create({ ...data, role: data.role ?? USER_ROLES.USER });
    logger.info(`Usuario creado: ${user._id}`, { role: user.role });
    return user;
  }

  async update(id, data) {
    this.assertValidRole(data.role);

    if (data.email && await this.repository.existsByEmail(data.email, id)) {
      throw new EmailAlreadyRegisteredError();
    }

    const user = await this.repository.update(id, data);
    if (!user) {
      throw new UserNotFoundError();
    }
    return user;
  }

  async delete(id) {
    const user = await this.repository.delete(id);
    if (!user) {
      throw new UserNotFoundError();
    }
    // Sin usuario, sus documentos no tienen a quién pertenecer: se borran del disco
    await Promise.all((user.documents ?? []).map((document) => this.files.discard(document.path)));
    return user;
  }

  // Carga un documento (DNI, licencia, comprobante de domicilio) y lo asocia al usuario.
  // Multer ya dejó el archivo en uploads/tmp; acá se valida, se mueve a su carpeta
  // y se guardan los metadatos. Si algo falla, el archivo se borra.
  async uploadDocument(id, file, documentType) {
    let filePath = file?.path;
    try {
      this.files.assertFilePresent(file, UPLOADS.FIELDS.USER_DOCUMENT);
      const type = this.files.resolveDocumentType(documentType, USER_DOCUMENT_TYPES);
      await this.files.assertContentMatchesType(file);

      const user = await this.repository.findById(id);
      if (!user) {
        throw new UserNotFoundError();
      }

      const stored = await this.files.store(file, folderForDocument(type));
      filePath = stored.path;

      const updated = await this.repository.addDocument(id, { ...stored, documentType: type, uploadedAt: new Date() });
      if (!updated) {
        throw new UserNotFoundError(); // el usuario se borró mientras se subía el archivo
      }

      const document = updated.documents.at(-1);
      logger.info(`Documento cargado para el usuario ${id}`, {
        documentType: type,
        fileName: document.fileName,
        size: document.size
      });
      return { document, user: updated };
    } catch (error) {
      await this.files.discard(filePath);
      throw error;
    }
  }
}

export default new UsersService(usersRepository, filesService);
