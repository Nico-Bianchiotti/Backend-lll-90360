import { randomBytes } from 'node:crypto';
import deliveriesRepository from '../repositories/deliveries.repository.js';
import ordersRepository from '../repositories/orders.repository.js';
import usersRepository from '../repositories/users.repository.js';
import filesService from './files.service.js';
import {
  RequestValidationError,
  OrderNotFoundError,
  UserNotFoundError,
  DeliveryNotFoundError,
  DeliveryAlreadyExistsError,
  InvalidDeliveryStatusError,
  UserNotCourierError,
  DeliveryCourierRequiredError,
  DeliveryStatusLockedError
} from '../errors/customErrors.js';
import { assertValidId } from '../utils/validators.js';
import { parsePagination, buildPagination, readQueryFilter } from '../utils/pagination.js';
import { USER_ROLES, DELIVERY_STATUS, PROOF_TYPES, UPLOADS } from '../constants/index.js';
import { logger } from '../config/logger.js';

// Estados finales: una entrega completada o cancelada ya no cambia.
const FINAL_STATUSES = Object.freeze([DELIVERY_STATUS.DELIVERED, DELIVERY_STATUS.CANCELLED]);

// Estados que solo tienen sentido si hay un repartidor asignado.
const STATUSES_WITH_COURIER = Object.freeze([
  DELIVERY_STATUS.ASSIGNED,
  DELIVERY_STATUS.IN_TRANSIT,
  DELIVERY_STATUS.DELIVERED
]);

const generateTrackingCode = () => `SN-${randomBytes(5).toString('hex').toUpperCase()}`;

export class DeliveriesService {
  constructor({ deliveries, orders, users, files }) {
    this.deliveriesRepository = deliveries;
    this.ordersRepository = orders;
    this.usersRepository = users;
    this.files = files;
  }

  // Regla: solo un usuario existente con rol repartidor puede hacer entregas.
  async assertCourier(courierId) {
    assertValidId(courierId, 'courier');
    const courier = await this.usersRepository.findById(courierId);
    if (!courier) {
      throw new UserNotFoundError('No se encontró el repartidor indicado');
    }
    if (courier.role !== USER_ROLES.COURIER) {
      throw new UserNotCourierError(courier.role);
    }
  }

  assertNotFinal(delivery) {
    if (FINAL_STATUSES.includes(delivery.status)) {
      throw new DeliveryStatusLockedError(delivery.status);
    }
  }

  // Listado paginado (?page, ?limit) con filtros opcionales: ?status y ?courier (ID del repartidor)
  async getAll(query = {}) {
    const pagination = parsePagination(query);
    const status = readQueryFilter(query, 'status');
    const courier = readQueryFilter(query, 'courier');

    if (status !== undefined && !Object.values(DELIVERY_STATUS).includes(status)) {
      throw new InvalidDeliveryStatusError(status);
    }
    if (courier !== undefined) assertValidId(courier, 'courier');

    const { docs, totalDocs } = await this.deliveriesRepository.paginate({ status, courier }, pagination);
    return { docs, pagination: buildPagination(pagination, totalDocs) };
  }

  async getById(id) {
    const delivery = await this.deliveriesRepository.findById(id);
    if (!delivery) throw new DeliveryNotFoundError();
    return delivery;
  }

  async create(data) {
    const { order: orderId, courier: courierId, estimatedDate } = data;

    if (!orderId) {
      throw new RequestValidationError('La entrega debe indicar el pedido (order)');
    }
    assertValidId(orderId, 'order');
    if (estimatedDate !== undefined && Number.isNaN(new Date(estimatedDate).getTime())) {
      throw new RequestValidationError('estimatedDate debe ser una fecha válida (por ejemplo 2026-12-01)');
    }

    const order = await this.ordersRepository.findById(orderId);
    if (!order) {
      throw new OrderNotFoundError();
    }
    // Regla: cada pedido tiene, como máximo, una entrega.
    if (await this.deliveriesRepository.existsByOrder(order._id)) {
      throw new DeliveryAlreadyExistsError();
    }
    if (courierId) {
      await this.assertCourier(courierId);
    }

    // El estado inicial y el código de seguimiento los define el negocio
    const delivery = await this.deliveriesRepository.create({
      order: order._id,
      courier: courierId ?? null,
      status: courierId ? DELIVERY_STATUS.ASSIGNED : DELIVERY_STATUS.PENDING,
      trackingCode: generateTrackingCode(),
      estimatedDate
    });

    if (!courierId) {
      logger.warning(`Entrega ${delivery._id} creada sin repartidor asignado`, { orderId: String(order._id) });
    }
    logger.info(`Entrega creada correctamente: ${delivery._id}`, {
      orderId: String(order._id),
      trackingCode: delivery.trackingCode
    });
    return delivery;
  }

  async updateStatus(id, status) {
    if (!Object.values(DELIVERY_STATUS).includes(status)) {
      throw new InvalidDeliveryStatusError(status);
    }

    const delivery = await this.getById(id);
    this.assertNotFinal(delivery);

    if (STATUSES_WITH_COURIER.includes(status) && !delivery.courier) {
      throw new DeliveryCourierRequiredError(status);
    }

    const changes = { status };
    if (status === DELIVERY_STATUS.DELIVERED) {
      changes.deliveredAt = new Date();
    }

    const updated = await this.deliveriesRepository.update(id, changes);
    logger.info(`Entrega ${id} cambió de estado: ${delivery.status} → ${status}`);
    return updated;
  }

  async assignCourier(id, courierId) {
    if (!courierId) {
      throw new RequestValidationError('Se debe indicar el repartidor (courier)');
    }

    const delivery = await this.getById(id);
    this.assertNotFinal(delivery);
    await this.assertCourier(courierId);

    const changes = { courier: courierId };
    // Una entrega pendiente pasa a "asignada" al recibir repartidor
    if (delivery.status === DELIVERY_STATUS.PENDING) {
      changes.status = DELIVERY_STATUS.ASSIGNED;
    }

    const updated = await this.deliveriesRepository.update(id, changes);
    logger.info(`Entrega ${id}: repartidor asignado`, { courierId: String(courierId) });
    return updated;
  }

  // Asocia un comprobante (remito firmado, firma, foto del paquete) a la entrega.
  // Si no se indica el tipo, se toma como comprobante de entrega (delivery_receipt).
  async addProof(id, file, documentType) {
    let filePath = file?.path;
    try {
      this.files.assertFilePresent(file, UPLOADS.FIELDS.DELIVERY_PROOF);
      const type = this.files.resolveDocumentType(documentType, PROOF_TYPES, PROOF_TYPES.DELIVERY_RECEIPT);
      await this.files.assertContentMatchesType(file);

      // Valida que la entrega exista (404 si no)
      await this.getById(id);

      const stored = await this.files.store(file, UPLOADS.FOLDERS.DELIVERY_PROOFS);
      filePath = stored.path;

      const updated = await this.deliveriesRepository.addProof(id, { ...stored, documentType: type, uploadedAt: new Date() });
      if (!updated) {
        throw new DeliveryNotFoundError();
      }

      const proof = updated.proofs.at(-1);
      logger.info(`Comprobante asociado a la entrega ${id}`, {
        documentType: type,
        trackingCode: updated.trackingCode,
        fileName: proof.fileName,
        size: proof.size
      });
      return { proof, delivery: updated };
    } catch (error) {
      await this.files.discard(filePath);
      throw error;
    }
  }
}

export default new DeliveriesService({
  deliveries: deliveriesRepository,
  orders: ordersRepository,
  users: usersRepository,
  files: filesService
});
