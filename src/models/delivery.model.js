import mongoose from 'mongoose';
import { DELIVERY_STATUS, PROOF_TYPES } from '../constants/index.js';
import { createFileMetadataSchema } from './fileMetadata.schema.js';

const deliverySchema = new mongoose.Schema({
  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Order',
    required: [true, 'La entrega debe estar asociada a un pedido'],
    unique: true
  },
  courier: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  status: {
    type: String,
    enum: Object.values(DELIVERY_STATUS),
    default: DELIVERY_STATUS.PENDING
  },
  trackingCode: {
    type: String,
    required: [true, 'El código de seguimiento es obligatorio'],
    unique: true,
    trim: true
  },
  estimatedDate: {
    type: Date
  },
  deliveredAt: {
    type: Date,
    default: null
  },
  // Comprobantes (solo metadatos: el archivo queda en uploads/deliveries/proofs)
  proofs: {
    type: [createFileMetadataSchema(PROOF_TYPES)],
    default: []
  }
}, {
  timestamps: true
});

// Índices para los listados: orden por fecha y filtros por estado y repartidor
deliverySchema.index({ createdAt: -1 });
deliverySchema.index({ status: 1, createdAt: -1 });
deliverySchema.index({ courier: 1, createdAt: -1 });

const Delivery = mongoose.model('Delivery', deliverySchema);

export default Delivery;
