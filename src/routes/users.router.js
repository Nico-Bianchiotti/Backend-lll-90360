import { Router } from 'express';
import { validateIdParam } from '../middlewares/validateIdParam.js';
import { uploadFile } from '../middlewares/uploadFile.js';
import { UPLOADS } from '../constants/index.js';
import usersController from '../controllers/users.controller.js';

const router = Router();

// Valida el formato de :id antes de llegar al controller
router.param('id', validateIdParam);

router.get('/', usersController.getAll);
router.get('/:id', usersController.getById);
router.post('/', usersController.create);
router.put('/:id', usersController.update);
router.delete('/:id', usersController.delete);

// Carga de documentos: el archivo viaja en el campo "document" (multipart/form-data)
router.post('/:id/documents', uploadFile(UPLOADS.FIELDS.USER_DOCUMENT), usersController.uploadDocument);

export default router;
