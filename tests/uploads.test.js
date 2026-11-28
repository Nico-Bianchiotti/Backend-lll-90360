import { expect } from 'chai';
import { api, expectError, expectSuccess } from './helpers/api.js';
import { clearDatabase } from './helpers/db.js';
import {
  createClient,
  createCourier,
  createOrder,
  createDelivery,
  NON_EXISTENT_ID,
  INVALID_ID
} from './helpers/fixtures.js';
import {
  pdfFile,
  pngFile,
  oversizedPdfFile,
  filesIn,
  fileExists,
  removeTestUploads,
  captureLogs
} from './helpers/files.js';
import User from '../src/models/user.model.js';
import { UPLOADS } from '../src/constants/index.js';

const PDF = { filename: 'dni-frente.pdf', contentType: 'application/pdf' };
const PNG = { filename: 'firma.png', contentType: 'image/png' };

// Después de un error, no debe quedar ningún archivo suelto en uploads/tmp
const expectTmpEmpty = async () => {
  expect(await filesIn(UPLOADS.FOLDERS.TMP)).to.be.empty;
};

describe('Carga de archivos', () => {
  beforeEach(async () => {
    await clearDatabase();
    await removeTestUploads();
  });
  after(removeTestUploads);

  describe('POST /api/users/:id/documents', () => {
    const uploadDocument = (userId) => api.post(`/api/users/${userId}/documents`);

    it('carga un documento: guarda el archivo en su carpeta y los metadatos en el usuario', async () => {
      const user = await createClient();

      const res = await uploadDocument(user._id)
        .field('documentType', 'identity')
        .attach('document', pdfFile(), PDF);

      const payload = expectSuccess(res, 201);
      expect(res.body.message).to.equal('Documento cargado correctamente');

      const { document } = payload;
      expect(document).to.include({ originalName: 'dni-frente.pdf', mimeType: 'application/pdf', documentType: 'identity' });
      expect(document.size).to.equal(pdfFile().length);
      expect(document.fileName).to.match(new RegExp(`^${user._id}-\\d+-[0-9a-f]{8}\\.pdf$`));
      expect(document.path).to.equal(`uploads-test/users/documents/${document.fileName}`);
      expect(document).to.have.property('uploadedAt');

      // La respuesta trae el usuario actualizado (sin contraseña)
      expect(payload.user._id).to.equal(user._id);
      expect(payload.user).to.not.have.property('password');
      expect(payload.user.documents).to.have.lengthOf(1);

      // El archivo está en el disco y en la base quedaron solo los metadatos
      expect(await fileExists(document.path)).to.equal(true);
      const saved = await User.findById(user._id).lean();
      expect(saved.documents).to.have.lengthOf(1);
      expect(saved.documents[0]).to.have.all.keys('_id', 'originalName', 'fileName', 'path', 'mimeType', 'size', 'documentType', 'uploadedAt');
      await expectTmpEmpty();
    });

    it('guarda la licencia de conducir en la carpeta de licencias', async () => {
      const courier = await createCourier();

      const res = await uploadDocument(courier._id)
        .field('documentType', 'driver_license')
        .attach('document', pngFile(), { filename: 'licencia.png', contentType: 'image/png' });

      const { document } = expectSuccess(res, 201);
      expect(document.path).to.equal(`uploads-test/users/licenses/${document.fileName}`);
      expect(await fileExists(document.path)).to.equal(true);
    });

    it('400 FILE_REQUIRED si no se envía el archivo', async () => {
      const user = await createClient();

      const res = await uploadDocument(user._id).field('documentType', 'identity');

      expectError(res, 400, 'FILE_REQUIRED');
      expect(res.body.message).to.include('"document"');
    });

    it('400 INVALID_DOCUMENT_TYPE si el tipo de documento no es válido, y no deja el archivo guardado', async () => {
      const user = await createClient();

      const res = await uploadDocument(user._id)
        .field('documentType', 'pasaporte')
        .attach('document', pdfFile(), PDF);

      expectError(res, 400, 'INVALID_DOCUMENT_TYPE');
      expect(res.body.message).to.include('identity, driver_license, proof_of_address');
      await expectTmpEmpty();
      expect(await filesIn(UPLOADS.FOLDERS.USER_DOCUMENTS)).to.be.empty;
    });

    it('400 VALIDATION_ERROR si falta el tipo de documento', async () => {
      const user = await createClient();

      const res = await uploadDocument(user._id).attach('document', pdfFile(), PDF);

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(res.body.message).to.include('documentType');
      await expectTmpEmpty();
    });

    it('404 USER_NOT_FOUND si el usuario no existe, y no deja el archivo guardado', async () => {
      const res = await uploadDocument(NON_EXISTENT_ID)
        .field('documentType', 'identity')
        .attach('document', pdfFile(), PDF);

      expectError(res, 404, 'USER_NOT_FOUND');
      await expectTmpEmpty();
      expect(await filesIn(UPLOADS.FOLDERS.USER_DOCUMENTS)).to.be.empty;
    });

    it('400 INVALID_ID si el ID del usuario no tiene formato válido', async () => {
      const res = await uploadDocument(INVALID_ID)
        .field('documentType', 'identity')
        .attach('document', pdfFile(), PDF);

      expectError(res, 400, 'INVALID_ID');
    });

    it('415 INVALID_FILE_TYPE si el formato no está permitido', async () => {
      const user = await createClient();

      const res = await uploadDocument(user._id)
        .field('documentType', 'identity')
        .attach('document', Buffer.from('hola'), { filename: 'notas.txt', contentType: 'text/plain' });

      expectError(res, 415, 'INVALID_FILE_TYPE');
      expect(res.body.message).to.include('.pdf, .jpg, .jpeg, .png');
      await expectTmpEmpty();
    });

    it('415 INVALID_FILE_TYPE si el contenido no corresponde al formato declarado', async () => {
      const user = await createClient();

      const res = await uploadDocument(user._id)
        .field('documentType', 'identity')
        .attach('document', Buffer.from('MZ esto es un ejecutable'), PDF);

      expectError(res, 415, 'INVALID_FILE_TYPE');
      await expectTmpEmpty();
    });

    it('413 FILE_TOO_LARGE si el archivo supera el tamaño máximo', async () => {
      const user = await createClient();

      const res = await uploadDocument(user._id)
        .field('documentType', 'identity')
        .attach('document', oversizedPdfFile(), PDF);

      expectError(res, 413, 'FILE_TOO_LARGE');
      expect(res.body.message).to.include(`${UPLOADS.MAX_FILE_SIZE_MB} MB`);
      await expectTmpEmpty();
    });

    it('400 UNEXPECTED_FILE_FIELD si el archivo se envía en otro campo', async () => {
      const user = await createClient();

      const res = await uploadDocument(user._id)
        .field('documentType', 'identity')
        .attach('archivo', pdfFile(), PDF);

      expectError(res, 400, 'UNEXPECTED_FILE_FIELD');
      expect(res.body.message).to.include('"archivo"').and.include('"document"');
      await expectTmpEmpty();
    });

    it('registra en el logger la carga exitosa y el intento de tipo no permitido', async () => {
      const user = await createClient();

      const logs = await captureLogs(async () => {
        await uploadDocument(user._id).field('documentType', 'identity').attach('document', pdfFile(), PDF);
        await uploadDocument(user._id).field('documentType', 'identity')
          .attach('document', Buffer.from('hola'), { filename: 'notas.txt', contentType: 'text/plain' });
      });

      const success = logs.find((entry) => entry.level === 'info' && entry.message.startsWith('Documento cargado'));
      expect(success).to.include({ documentType: 'identity' });
      const rejected = logs.find((entry) => entry.level === 'warning' && entry.message.includes('tipo de archivo no permitido'));
      expect(rejected).to.include({ originalName: 'notas.txt', mimeType: 'text/plain' });
    });

    it('al eliminar el usuario se borran sus documentos del disco', async () => {
      const user = await createClient();
      const upload = await uploadDocument(user._id).field('documentType', 'identity').attach('document', pdfFile(), PDF);
      const { document } = expectSuccess(upload, 201);

      const res = await api.delete(`/api/users/${user._id}`);

      expectSuccess(res, 200);
      expect(await fileExists(document.path)).to.equal(false);
    });
  });

  describe('POST /api/deliveries/:id/proofs', () => {
    const uploadProof = (deliveryId) => api.post(`/api/deliveries/${deliveryId}/proofs`);

    const createDeliveryForTest = async () => {
      const client = await createClient();
      const order = await createOrder(client._id);
      return createDelivery(order._id);
    };

    it('asocia un comprobante a la entrega (tipo por defecto: delivery_receipt)', async () => {
      const delivery = await createDeliveryForTest();

      const res = await uploadProof(delivery._id).attach('proof', pngFile(), PNG);

      const payload = expectSuccess(res, 201);
      expect(res.body.message).to.equal('Comprobante asociado a la entrega');
      expect(payload.proof).to.include({ originalName: 'firma.png', mimeType: 'image/png', documentType: 'delivery_receipt' });
      expect(payload.proof.path).to.equal(`uploads-test/deliveries/proofs/${payload.proof.fileName}`);
      expect(payload.delivery._id).to.equal(delivery._id);
      expect(payload.delivery.trackingCode).to.equal(delivery.trackingCode);
      expect(payload.delivery.proofs).to.have.lengthOf(1);
      expect(await fileExists(payload.proof.path)).to.equal(true);
    });

    it('acepta un tipo de comprobante válido', async () => {
      const delivery = await createDeliveryForTest();

      const res = await uploadProof(delivery._id)
        .field('documentType', 'recipient_signature')
        .attach('proof', pngFile(), PNG);

      const { proof } = expectSuccess(res, 201);
      expect(proof.documentType).to.equal('recipient_signature');
    });

    it('404 DELIVERY_NOT_FOUND si la entrega no existe, y no deja el archivo guardado', async () => {
      const res = await uploadProof(NON_EXISTENT_ID).attach('proof', pngFile(), PNG);

      expectError(res, 404, 'DELIVERY_NOT_FOUND');
      await expectTmpEmpty();
      expect(await filesIn(UPLOADS.FOLDERS.DELIVERY_PROOFS)).to.be.empty;
    });

    it('400 INVALID_DOCUMENT_TYPE si el tipo de comprobante no es válido', async () => {
      const delivery = await createDeliveryForTest();

      const res = await uploadProof(delivery._id)
        .field('documentType', 'identity')
        .attach('proof', pngFile(), PNG);

      expectError(res, 400, 'INVALID_DOCUMENT_TYPE');
      expect(res.body.message).to.include('delivery_receipt, recipient_signature, package_photo');
      await expectTmpEmpty();
    });

    it('400 FILE_REQUIRED si no se envía el archivo', async () => {
      const delivery = await createDeliveryForTest();

      const res = await uploadProof(delivery._id).field('documentType', 'package_photo');

      expectError(res, 400, 'FILE_REQUIRED');
      expect(res.body.message).to.include('"proof"');
    });
  });
});
