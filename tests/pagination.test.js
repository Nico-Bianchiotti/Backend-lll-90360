import { expect } from 'chai';
import { api, expectError, expectSuccess } from './helpers/api.js';
import { clearDatabase } from './helpers/db.js';
import { createClient, createCourier, createOrder, createDelivery, createProduct, INVALID_ID } from './helpers/fixtures.js';
import { ORDER_STATUS, DELIVERY_STATUS, PAGINATION } from '../src/constants/index.js';

// Crea varios clientes de a uno (cada uno con su email único)
const createClients = async (amount) => {
  for (let i = 0; i < amount; i += 1) {
    await createClient();
  }
};

describe('Listados paginados y con filtros', () => {
  beforeEach(clearDatabase);

  describe('Paginación (GET /api/users como ejemplo)', () => {
    it('por defecto devuelve la página 1 con 10 resultados y los metadatos de paginación', async () => {
      await createClients(12);

      const res = await api.get('/api/users');

      const users = expectSuccess(res, 200);
      expect(users).to.have.lengthOf(PAGINATION.DEFAULT_LIMIT);
      expect(res.body.pagination).to.deep.equal({
        page: 1,
        limit: 10,
        totalDocs: 12,
        totalPages: 2,
        hasPrevPage: false,
        hasNextPage: true,
        prevPage: null,
        nextPage: 2
      });
    });

    it('respeta page y limit (?page=3&limit=5 devuelve los 2 últimos de 12)', async () => {
      await createClients(12);

      const res = await api.get('/api/users?page=3&limit=5');

      expect(expectSuccess(res, 200)).to.have.lengthOf(2);
      expect(res.body.pagination).to.include({ page: 3, limit: 5, totalPages: 3, hasNextPage: false, nextPage: null, prevPage: 2 });
    });

    it('el listado no incluye la contraseña ni los documentos del usuario', async () => {
      await createClient();

      const [user] = expectSuccess(await api.get('/api/users'), 200);

      expect(user).to.not.have.any.keys('password', 'documents');
    });

    it(`400 INVALID_PAGINATION si limit supera el máximo (${PAGINATION.MAX_LIMIT}), o page no es un entero positivo`, async () => {
      const tooMany = await api.get(`/api/users?limit=${PAGINATION.MAX_LIMIT + 1}`);
      expectError(tooMany, 400, 'INVALID_PAGINATION');
      expect(tooMany.body.message).to.include(`entre 1 y ${PAGINATION.MAX_LIMIT}`);

      expectError(await api.get('/api/users?page=0'), 400, 'INVALID_PAGINATION');
      expectError(await api.get('/api/users?page=abc'), 400, 'INVALID_PAGINATION');
    });
  });

  describe('Filtros', () => {
    it('GET /api/users?role=courier devuelve solo repartidores; un rol inexistente responde 400 INVALID_ROLE', async () => {
      await createClients(2);
      await createCourier();

      const res = await api.get('/api/users?role=courier');

      const users = expectSuccess(res, 200);
      expect(users).to.have.lengthOf(1);
      expect(users[0].role).to.equal('courier');
      expect(res.body.pagination.totalDocs).to.equal(1);

      expectError(await api.get('/api/users?role=chofer'), 400, 'INVALID_ROLE');
    });

    it('GET /api/orders filtra por estado y por cliente; valores inválidos responden 400', async () => {
      const client = await createClient();
      const other = await createClient();
      await createOrder(client._id);
      await createOrder(client._id, { status: ORDER_STATUS.CANCELLED });
      await createOrder(other._id);

      const cancelled = expectSuccess(await api.get('/api/orders?status=cancelled'), 200);
      expect(cancelled).to.have.lengthOf(1);
      expect(cancelled[0].status).to.equal(ORDER_STATUS.CANCELLED);

      const fromClient = expectSuccess(await api.get(`/api/orders?user=${client._id}`), 200);
      expect(fromClient).to.have.lengthOf(2);
      fromClient.forEach((order) => expect(order.user._id).to.equal(client._id));

      expectError(await api.get('/api/orders?status=perdido'), 400, 'INVALID_ORDER_STATUS');
      expectError(await api.get(`/api/orders?user=${INVALID_ID}`), 400, 'INVALID_ID');
    });

    it('GET /api/deliveries filtra por repartidor y no incluye los comprobantes en el listado', async () => {
      const client = await createClient();
      const courier = await createCourier();
      const assignedOrder = await createOrder(client._id);
      const pendingOrder = await createOrder(client._id);
      await createDelivery(assignedOrder._id, { courier: courier._id, status: DELIVERY_STATUS.ASSIGNED });
      await createDelivery(pendingOrder._id);

      const deliveries = expectSuccess(await api.get(`/api/deliveries?courier=${courier._id}`), 200);

      expect(deliveries).to.have.lengthOf(1);
      expect(deliveries[0].courier._id).to.equal(courier._id);
      expect(deliveries[0]).to.not.have.property('proofs');
      expectError(await api.get('/api/deliveries?status=perdida'), 400, 'INVALID_DELIVERY_STATUS');
    });

    it('GET /api/products también está paginado (con ?all=true incluye los agotados)', async () => {
      await createProduct();
      await createProduct({ stock: 0, status: 'out_of_stock' });

      const available = await api.get('/api/products?limit=1');
      expect(expectSuccess(available, 200)).to.have.lengthOf(1);
      expect(available.body.pagination).to.include({ totalDocs: 1, limit: 1 });

      const all = await api.get('/api/products?all=true&limit=1');
      expect(all.body.pagination).to.include({ totalDocs: 2, totalPages: 2, hasNextPage: true });
    });

    it('400 VALIDATION_ERROR si un filtro se envía repetido (?role=user&role=courier)', async () => {
      const res = await api.get('/api/users?role=user&role=courier');

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(res.body.message).to.include('"role"');
    });
  });
});
