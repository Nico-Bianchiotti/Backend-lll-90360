import mongoose from 'mongoose';
import User from '../models/user.model.js';

const PUBLIC_FIELDS = '-password -__v';
// En los listados no se envían los documentos (se ven en GET /api/users/:id)
const LIST_FIELDS = `${PUBLIC_FIELDS} -documents`;

const toPublicUser = (userDocument) => {
  const user = userDocument.toObject({ versionKey: false });
  delete user.password;
  return user;
};

class UsersRepository {
  // Una página de usuarios, opcionalmente filtrada por rol.
  // La consulta y el conteo se hacen en paralelo.
  async paginate({ role } = {}, { skip, limit }) {
    const filter = {};
    if (role) filter.role = role;
    const [docs, totalDocs] = await Promise.all([
      User.find(filter).select(LIST_FIELDS).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      User.countDocuments(filter)
    ]);
    return { docs, totalDocs };
  }

  async findById(id) {
    if (!mongoose.isValidObjectId(id)) return null;
    return User.findById(id).select(PUBLIC_FIELDS).lean();
  }

  // excludeId permite ignorar al propio usuario al editarlo
  async existsByEmail(email, excludeId = null) {
    const filter = { email: String(email).trim().toLowerCase() };
    if (excludeId && mongoose.isValidObjectId(excludeId)) filter._id = { $ne: excludeId };
    const user = await User.exists(filter);
    return Boolean(user);
  }

  async create(data) {
    const user = await User.create(data);
    return toPublicUser(user);
  }

  async update(id, data) {
    if (!mongoose.isValidObjectId(id)) return null;
    return User.findByIdAndUpdate(id, data, { new: true, runValidators: true })
      .select(PUBLIC_FIELDS)
      .lean();
  }

  async delete(id) {
    if (!mongoose.isValidObjectId(id)) return null;
    return User.findByIdAndDelete(id).select(PUBLIC_FIELDS).lean();
  }

  // Agrega los metadatos de un documento al usuario y devuelve el usuario actualizado
  async addDocument(id, document) {
    if (!mongoose.isValidObjectId(id)) return null;
    return User.findByIdAndUpdate(id, { $push: { documents: document } }, { new: true, runValidators: true })
      .select(PUBLIC_FIELDS)
      .lean();
  }

  // Indica si hay conexión activa con la base (1 = conectado)
  isAvailable() {
    return mongoose.connection.readyState === 1;
  }

  get collectionName() {
    return User.collection.collectionName;
  }

  // Carga masiva (usada por la carga de datos de prueba)
  async insertMany(users) {
    const created = await User.insertMany(users);
    return created.map(toPublicUser);
  }

  async findIdsByEmailDomain(domain) {
    const escaped = domain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const users = await User.find({ email: { $regex: `@${escaped}$` } }).select('_id').lean();
    return users.map((user) => user._id);
  }

  async deleteByIds(ids) {
    const result = await User.deleteMany({ _id: { $in: ids } });
    return result.deletedCount;
  }
}

export default new UsersRepository();
