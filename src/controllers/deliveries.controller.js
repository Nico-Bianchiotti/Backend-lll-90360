import deliveriesService from '../services/deliveries.service.js';
import { HTTP_STATUS } from '../constants/index.js';

class DeliveriesController {
  async getAll(req, res, next) {
    try {
      const { docs, pagination } = await deliveriesService.getAll(req.query);
      res.status(HTTP_STATUS.OK).json({ status: 'success', payload: docs, pagination });
    } catch (error) {
      next(error);
    }
  }

  async getById(req, res, next) {
    try {
      const delivery = await deliveriesService.getById(req.params.id);
      res.status(HTTP_STATUS.OK).json({ status: 'success', payload: delivery });
    } catch (error) {
      next(error);
    }
  }

  async create(req, res, next) {
    try {
      const delivery = await deliveriesService.create(req.body);
      res.status(HTTP_STATUS.CREATED).json({ status: 'success', payload: delivery });
    } catch (error) {
      next(error);
    }
  }

  async updateStatus(req, res, next) {
    try {
      const delivery = await deliveriesService.updateStatus(req.params.id, req.body.status);
      res.status(HTTP_STATUS.OK).json({ status: 'success', payload: delivery });
    } catch (error) {
      next(error);
    }
  }

  async assignCourier(req, res, next) {
    try {
      const delivery = await deliveriesService.assignCourier(req.params.id, req.body.courier);
      res.status(HTTP_STATUS.OK).json({ status: 'success', payload: delivery });
    } catch (error) {
      next(error);
    }
  }

  // POST /api/deliveries/:id/proofs (multipart/form-data: proof + documentType opcional)
  async addProof(req, res, next) {
    try {
      const result = await deliveriesService.addProof(req.params.id, req.file, req.body?.documentType);
      res.status(HTTP_STATUS.CREATED).json({
        status: 'success',
        message: 'Comprobante asociado a la entrega',
        payload: result
      });
    } catch (error) {
      next(error);
    }
  }
}

export default new DeliveriesController();
