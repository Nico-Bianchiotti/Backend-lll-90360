import mongoose from 'mongoose';
import { USER_ROLES, USER_DOCUMENT_TYPES } from '../constants/index.js';
import { createFileMetadataSchema } from './fileMetadata.schema.js';

const userSchema = new mongoose.Schema({
  firstName: {
    type: String,
    required: [true, 'El nombre es obligatorio'],
    trim: true
  },
  lastName: {
    type: String,
    required: [true, 'El apellido es obligatorio'],
    trim: true
  },
  email: {
    type: String,
    required: [true, 'El email es obligatorio'],
    unique: true,
    trim: true,
    lowercase: true
  },
  password: {
    type: String,
    required: [true, 'La contraseña es obligatoria']
  },
  role: {
    type: String,
    enum: Object.values(USER_ROLES),
    default: USER_ROLES.USER
  },
  // Solo metadatos: el archivo queda en uploads/users/...
  documents: {
    type: [createFileMetadataSchema(USER_DOCUMENT_TYPES)],
    default: []
  }
}, {
  timestamps: true
});

// Índices para los listados: orden por fecha y filtro por rol
userSchema.index({ createdAt: -1 });
userSchema.index({ role: 1, createdAt: -1 });

const User = mongoose.model('User', userSchema);

export default User;
