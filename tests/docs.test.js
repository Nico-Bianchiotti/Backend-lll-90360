import { expect } from 'chai';
import { api } from './helpers/api.js';

describe('Swagger - /api/docs', () => {
  it('GET /api/docs/ devuelve la página de Swagger UI', async () => {
    const res = await api.get('/api/docs/');

    expect(res.status).to.equal(200);
    expect(res.headers['content-type']).to.match(/text\/html/);
    expect(res.text).to.include('swagger-ui');
    expect(res.text).to.include('ShipNow API - Documentación');
  });

  it('GET /api/docs.json devuelve la especificación OpenAPI con su información, tags y schemas', async () => {
    const res = await api.get('/api/docs.json');

    expect(res.status).to.equal(200);
    expect(res.body.openapi).to.equal('3.0.3');
    expect(res.body.info).to.include({ title: 'ShipNow API', version: '1.0.0' });
    expect(res.body.tags.map((tag) => tag.name)).to.include.members(['Users', 'Orders', 'Deliveries', 'Mocks', 'Logger']);
    expect(res.body.components.schemas).to.include.keys('User', 'Order', 'OrderItem', 'Delivery', 'ErrorResponse', 'SuccessResponse');
  });

  it('documenta las cargas de archivos como multipart/form-data, con su campo de archivo y los tipos permitidos', async () => {
    const res = await api.get('/api/docs.json');

    const userUpload = res.body.paths['/api/users/{id}/documents'].post;
    const userForm = userUpload.requestBody.content['multipart/form-data'].schema;
    expect(userForm.required).to.include.members(['document', 'documentType']);
    expect(userForm.properties.document).to.include({ type: 'string', format: 'binary' });
    expect(userForm.properties.documentType.enum).to.have.members(['identity', 'driver_license', 'proof_of_address']);
    expect(userUpload.responses).to.include.keys('201', '400', '404', '413', '415');

    const proofUpload = res.body.paths['/api/deliveries/{id}/proofs'].post;
    const proofForm = proofUpload.requestBody.content['multipart/form-data'].schema;
    expect(proofForm.properties.proof).to.include({ type: 'string', format: 'binary' });
    expect(proofForm.properties.documentType.enum).to.have.members(['delivery_receipt', 'recipient_signature', 'package_photo']);
    expect(proofUpload.responses).to.include.keys('201', '400', '404', '413', '415');
    expect(res.body.components.schemas).to.include.keys('FileMetadata', 'UserDocument', 'DeliveryProof');
  });
});
