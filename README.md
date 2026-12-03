# ShipNow API

API de ShipNow con Node.js, Express y MongoDB, organizada en una arquitectura por capas (Controller → Service → Repository), con un módulo de mocking para generar y cargar datos de prueba, un manejo de errores centralizado, logging profesional con Winston y documentación interactiva con Swagger en **`/api/docs`**.

## Requisitos

- Node.js 20.19 o superior (los tests usan Mocha 12)
- MongoDB (local o Atlas)

## Cómo correr el proyecto

1. Instalar las dependencias:

   ```bash
   npm install
   ```

2. Crear el archivo `.env` a partir del ejemplo y completar los valores:

   ```bash
   cp .env.example .env
   ```

   | Variable | Descripción | Ejemplo |
   | --- | --- | --- |
   | `PORT` | Puerto del servidor | `8080` |
   | `MONGODB_URI` | Cadena de conexión a MongoDB | `mongodb://localhost:27017/shipnow` |
   | `NODE_ENV` | Entorno: `development`, `production` o `test` | `development` |
   | `SHIPPING_API_KEY` | API key del servicio de envíos | `una_clave` |
   | `UPLOADS_DIR` | *(Opcional)* Carpeta de los archivos subidos | `uploads` (valor por defecto) |

3. Levantar el servidor:

   ```bash
   npm run dev   # desarrollo, con nodemon
   npm start     # producción
   ```

4. Correr los tests (ver [Testing](#testing)):

   ```bash
   npm test
   ```

Si falta alguna variable obligatoria (por ejemplo `MONGODB_URI`), la app no arranca y muestra cuál falta:

```
Error: Configuración inválida: faltan las variables de entorno MONGODB_URI. Revisá tu archivo .env (podés copiar .env.example como base).
```

## Estructura

```
src/
├── config/
│   ├── env.config.js      # Único lugar que lee process.env; valida las variables al arrancar
│   ├── logger.js          # Logger centralizado (Winston): niveles, formato, consola, archivos y rotación
│   ├── swagger.js         # Configuración de Swagger/OpenAPI y montaje de /api/docs
│   ├── upload.config.js   # Configuración centralizada de Multer: carpetas, nombres, tipos y tamaño máximo
│   └── db.js              # Conexión a MongoDB
├── constants/
│   └── index.js           # Roles, estados, prioridades, tarifas, parámetros de mocks y status HTTP (Object.freeze)
├── models/                # Schemas de Mongoose: User, Product, Order, Delivery y metadatos de archivos
├── mocks/                 # Generadores de datos falsos con Faker (forma de cada modelo)
├── repositories/          # Único lugar que usa los modelos de Mongoose (y files.repository.js, el único que toca el disco)
├── services/              # Reglas de negocio
├── controllers/           # Entrada HTTP: lee req, llama al service, arma res
├── routes/                # Conectan cada path con su método del controller
├── docs/                  # Documentación OpenAPI en YAML, un archivo por módulo + components.yaml (schemas)
├── errors/
│   ├── errorDictionary.js # Diccionario: código → status HTTP y mensaje
│   └── customErrors.js    # AppError y los errores del dominio (UserNotFoundError, etc.)
├── middlewares/
│   ├── errorHandler.js    # Middleware global: única salida de las respuestas de error (y las registra en el log)
│   ├── httpLogger.js      # Registra cada petición HTTP con su status y duración
│   └── uploadFile.js      # Recibe un archivo con Multer y traduce sus errores al diccionario
├── utils/
│   └── emailProvider.js   # Proveedor de email simulado
├── app.js                 # Arma la app de Express
└── server.js              # Valida la config, conecta la base y levanta el servidor

tests/                     # Suite de tests funcionales (Mocha + Chai + Supertest), un archivo por módulo
logs/                      # Archivos de log generados (ignorados en Git, salvo .gitkeep)
logs-test/                 # Logs que generan los tests, separados de los de desarrollo (ignorada en Git)
uploads/                   # Archivos subidos por los usuarios (se crea al arrancar, ignorada en Git)
```

## Endpoints

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| GET | `/api/users` | Listar usuarios |
| POST | `/api/users` | Crear usuario |
| GET / PUT / DELETE | `/api/users/:id` | Obtener / actualizar / eliminar usuario |
| POST | `/api/users/:id/documents` | Cargar un documento del usuario (multipart/form-data, ver [Carga de archivos](#carga-de-archivos-multer)) |
| GET | `/api/products` | Listar productos con stock (`?all=true` incluye los que no tienen) |
| POST | `/api/products` | Crear producto |
| GET / PUT / DELETE | `/api/products/:id` | Obtener / actualizar / eliminar producto |
| GET | `/api/products/:id/shipping-cost` | Cotizar el envío de un producto |
| GET | `/api/orders` | Listar pedidos (con los datos públicos del usuario) |
| POST | `/api/orders` | Crear pedido (`user`, `items`, `deliveryAddress`, `priority` opcional) |
| GET | `/api/orders/:id` | Obtener un pedido |
| PATCH | `/api/orders/:id/status` | Cambiar el estado de un pedido (`{ "status": "assigned" }`) |
| GET | `/api/deliveries` | Listar entregas (con los datos públicos del pedido y del repartidor) |
| POST | `/api/deliveries` | Crear la entrega de un pedido (`order`, `courier` y `estimatedDate` opcionales) |
| GET | `/api/deliveries/:id` | Obtener una entrega |
| PATCH | `/api/deliveries/:id/status` | Cambiar el estado de una entrega (`{ "status": "in_transit" }`) |
| PATCH | `/api/deliveries/:id/courier` | Asignar repartidor a una entrega (`{ "courier": "ID" }`) |
| POST | `/api/deliveries/:id/proofs` | Asociar un comprobante a la entrega (multipart/form-data) |
| — | `/api/mocks/...` | Datos simulados y carga de datos de prueba (ver abajo) |
| GET | `/api/docs` | Documentación interactiva (Swagger UI). El JSON de la especificación está en `/api/docs.json` |
| GET | `/api/loggerTest` | Herramienta interna: genera un log de cada nivel (ver [Logging](#logging-y-monitoreo)) |

Las respuestas exitosas tienen la forma `{ "status": "success", "payload": ... }`. Las de error se explican en [Manejo de errores](#manejo-de-errores).

## Por qué separé la lógica entre Service y Repository

El criterio fue preguntarme, para cada línea, si cambiaría porque cambia **el negocio** o porque cambia **la base de datos**.

**En el Service quedaron las reglas de ShipNow**, que existirían igual aunque los datos estuvieran en otra base:

- El estado de un producto depende del stock (`stock > 0` → `available`, si no → `out_of_stock`).
- El catálogo público muestra solo productos disponibles, salvo que se pida `?all=true`.
- El costo de envío: tarifa plana de $10 en desarrollo, y $50 + 1% del valor declarado en producción.
- No se pueden crear ni ascender administradores desde la API pública.
- No puede haber dos productos con el mismo código ni dos usuarios con el mismo email.
- Avisar por email cuando se crea un producto.

**En el Repository quedó todo lo que depende de Mongoose**, y nada más:

- Las consultas y sus filtros (`findAvailable` filtra en la base con `{ stock: { $gt: 0 }, status: 'available' }` en lugar de traer todo y filtrar en memoria).
- Las proyecciones: el repositorio de usuarios nunca devuelve el campo `password`, y ninguno devuelve `__v`.
- Como resguardo, no consultar con un ID que no tenga formato de ObjectId (devuelve `null` en lugar de provocar un `CastError`). La validación principal del formato se hace antes, en la ruta (`router.param`) y en los services, y responde `400 INVALID_ID`.
- Devolver objetos planos (`.lean()`) en lugar de documentos de Mongoose, para que las demás capas no dependan de Mongoose.

Así, el Repository no es un "pasamanos" que solo hace `return Model.find()`, pero tampoco decide reglas: por ejemplo, ofrece `findAll()` y `findAvailable()`, y es el Service el que decide cuál usar.

Además, los Services reciben sus dependencias por el constructor (repositorio, proveedor de email y configuración). Eso permite probarlos más adelante con mocks, sin base de datos.

## Módulo de mocking (`/api/mocks`)

Genera usuarios, repartidores, pedidos y entregas de prueba con [Faker](https://fakerjs.dev/), sin cargar datos a mano. Los datos tienen la misma forma que los modelos reales y usan las constantes de `src/constants/index.js` para roles, estados y prioridades.

> Las rutas de mocks **solo existen fuera de producción**. Con `NODE_ENV=production`, `/api/mocks` responde 404.

### Endpoints

**Datos simulados (no se guardan en la base):**

| Método | Ruta | Parámetros | Qué devuelve |
| --- | --- | --- | --- |
| GET | `/api/mocks/users` | `qty`, `role` (opcional) | Usuarios. Sin `role`, mezcla clientes (`user`) y repartidores (`courier`) |
| GET | `/api/mocks/couriers` | `qty` | Repartidores (rol `courier`) |
| GET | `/api/mocks/orders` | `qty` | Pedidos con items, dirección de entrega, total, estado y prioridad |
| GET | `/api/mocks/deliveries` | `qty` | Entregas, cada una asociada a un pedido |
| GET | `/api/mocks/scenario` | `users`, `couriers`, `orders` | Un escenario completo y relacionado: clientes, repartidores, pedidos y entregas |

**Carga de datos de prueba (se guardan en MongoDB):**

| Método | Ruta | Parámetros | Qué hace |
| --- | --- | --- | --- |
| POST | `/api/mocks/seed` | `qty`, `role` (opcional) | Inserta `qty` usuarios |
| POST | `/api/mocks/seed/scenario` | `users`, `couriers`, `orders` | Inserta un escenario relacionado en `users`, `orders` y `deliveries` |
| DELETE | `/api/mocks/seed` | — | Borra **solo** los datos generados por los mocks |

- `qty`: entero entre 1 y 100 (por defecto 5).
- `role`: `admin`, `user` o `courier`.
- `scenario`: por defecto `users=5`, `couriers=2`, `orders=10`. `couriers` y `orders` pueden ser 0.
- En los dos `POST` de carga, los parámetros también pueden enviarse en el body como JSON (por ejemplo `{ "qty": 10 }` o `{ "users": 5, "couriers": 2, "orders": 10 }`). Si un valor está en el body y en la query, se usa el del body.
- Un valor inválido, negativo o fuera de rango, o un rol inexistente, responde `400` con el formato de error estándar (ver [Manejo de errores](#manejo-de-errores)).

### Ejemplos

`GET /api/mocks/users?qty=2`

```json
{
  "status": "success",
  "payload": [
    { "_id": "9c6c4dad4bdcdb3a71194d0d", "firstName": "María Eugenia", "lastName": "Espino Quintana", "email": "mariaeugenia.espinoquintana.9cnq@shipnow-mock.test", "role": "user" },
    { "_id": "f8c3fea8f27aa6fb046ddee0", "firstName": "Luisa", "lastName": "Ballesteros Tamayo", "email": "luisa.ballesterostamayo.b6gg@shipnow-mock.test", "role": "courier" }
  ]
}
```

`POST /api/mocks/seed?qty=10`

```json
{ "status": "success", "payload": { "inserted": 10, "collection": "users" } }
```

`POST /api/mocks/seed/scenario?users=5&couriers=2&orders=10`

```json
{
  "status": "success",
  "payload": {
    "inserted": { "users": 7, "orders": 10, "deliveries": 10 },
    "detail": { "clients": 5, "couriers": 2 }
  }
}
```

`DELETE /api/mocks/seed`

```json
{ "status": "success", "payload": { "deleted": { "users": 7, "orders": 10, "deliveries": 10 } } }
```

### Cómo probarlo

1. Levantar el servidor con `npm run dev` (`NODE_ENV=development`).
2. Desde Postman o el navegador, pedir datos simulados: `GET http://localhost:8080/api/mocks/scenario?users=2&couriers=1&orders=4`.
3. Cargar datos en la base: `POST http://localhost:8080/api/mocks/seed/scenario`.
4. Revisarlos en MongoDB Atlas (*Browse Collections*): las colecciones `users`, `orders` y `deliveries` tienen los registros nuevos, y `GET /api/users` lista los usuarios cargados.
5. Al terminar, limpiar con `DELETE http://localhost:8080/api/mocks/seed`.

### Evidencia de pruebas (Postman)

**Datos simulados:** `GET /api/mocks/scenario?users=2&couriers=1&orders=4` devuelve clientes, repartidores, pedidos y entregas relacionados, sin guardarlos.

![GET /api/mocks/scenario](docs/screenshots/01-get-scenario.png)

**Carga en MongoDB:** `POST /api/mocks/seed/scenario` inserta 7 usuarios (5 clientes y 2 repartidores), 10 pedidos y 10 entregas, y responde `201 Created`.

![POST /api/mocks/seed/scenario](docs/screenshots/02-post-seed-scenario.png)

**Limpieza:** `DELETE /api/mocks/seed` borra exactamente los registros que había cargado el seed.

![DELETE /api/mocks/seed](docs/screenshots/03-delete-seed.png)

### Relaciones y reglas que respetan los datos

- **Pedido ↔ usuario:** cada pedido pertenece a un usuario con rol `user` (cliente).
- **Entrega ↔ pedido:** cada pedido tiene exactamente una entrega (`order` es único en `deliveries`).
- **Entrega ↔ repartidor:** la entrega lleva repartidor solo si el estado del pedido lo requiere, y ese repartidor siempre tiene rol `courier`:

| Estado del pedido | Estado de la entrega | ¿Repartidor? |
| --- | --- | --- |
| `created` | `pending` | No |
| `assigned` | `assigned` | Sí |
| `picked_up` | `in_transit` | Sí |
| `in_transit` | `in_transit` | Sí |
| `delivered` | `delivered` (con `deliveredAt`) | Sí |
| `cancelled` | `cancelled` | No |

- Si se piden 0 repartidores, los pedidos solo pueden quedar `created` o `cancelled`.
- El `total` del pedido es la suma de `cantidad × precio unitario` de sus items.
- Los usuarios generados nunca son administradores, salvo que se pida `role=admin` explícitamente.
- La contraseña nunca se devuelve en las respuestas.

### Cómo se reparte en las capas

- `mocks/`: generadores que solo arman objetos con la forma de cada modelo (nombres, emails, direcciones, items). No deciden roles, estados ni relaciones.
- `services/mocks.service.js`: las reglas. Valida los parámetros, elige roles y estados, arma las relaciones entre pedidos, entregas y repartidores, y calcula el total de cada pedido.
- `repositories/`: la inserción masiva (`insertMany`) y el borrado de los datos de prueba. Son los únicos que tocan Mongoose.
- `controllers/mocks.controller.js` y `routes/mocks.router.js`: solo HTTP; la ruta conecta el path con el método del controller.

Los datos de prueba se identifican por el dominio de email `shipnow-mock.test` (un dominio reservado que no existe). Así `DELETE /api/mocks/seed` borra únicamente lo que generaron los mocks, sin tocar los datos cargados a mano.

## Manejo de errores

Todos los errores de la API salen de un único lugar, el middleware global `src/middlewares/errorHandler.js`, y siempre con la misma estructura.

### Estructura de la respuesta de error

```json
{
  "status": "error",
  "statusCode": 404,
  "error": "USER_NOT_FOUND",
  "message": "El usuario solicitado no existe"
}
```

| Campo | Qué es |
| --- | --- |
| `status` | Siempre `"error"` |
| `statusCode` | El mismo código HTTP de la respuesta |
| `error` | Código fijo del diccionario, pensado para que lo lea el frontend (`if (data.error === "USER_NOT_FOUND")`) |
| `message` | Explicación para personas. Puede incluir el detalle del caso (qué parámetro falló, qué valores se permiten) |

### Cómo está organizado

1. **Diccionario (`src/errors/errorDictionary.js`):** cada error conocido tiene un código, un status HTTP y un mensaje por defecto. Es la única fuente de esos valores.
2. **Errores personalizados (`src/errors/customErrors.js`):** `AppError` extiende `Error` y toma status y mensaje del diccionario. Cada caso del dominio tiene su clase: `UserNotFoundError`, `OrderNotFoundError`, `InvalidOrderStatusError`, `NegativeMockQuantityError`, `MockSeedFailedError`, etc.
3. **Detección en los services:** los services detectan el problema y **lanzan** el error (`throw new OrderNotFoundError()`). No conocen Express ni arman respuestas.
4. **Controllers:** no responden errores; solo los derivan con `next(error)`.
5. **Middleware global:** convierte cualquier error en la respuesta uniforme. Además traduce errores que no son nuestros:

| Origen | Código |
| --- | --- |
| Body con JSON mal formado | `INVALID_JSON` (400) |
| Validación del schema de Mongoose | `VALIDATION_ERROR` (400) |
| Clave duplicada en MongoDB | `DUPLICATE_KEY` (409) |
| Sin conexión con MongoDB | `DATABASE_UNAVAILABLE` (503) |
| Ruta inexistente | `ROUTE_NOT_FOUND` (404) |
| Cualquier error no previsto (un bug) | `INTERNAL_ERROR` (500), con mensaje genérico |

En los errores 500 el detalle técnico (stack, mensaje original) va **solo al log del servidor**; al cliente nunca le llegan rutas internas ni datos de conexión. Todos los errores quedan registrados con el logger: los 4xx como `warning` y los 5xx como `error`, con su stack (ver [Logging](#logging-y-monitoreo)).

### Diccionario de errores

| Código | Status | Cuándo ocurre |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Faltan datos obligatorios o tienen formato incorrecto |
| `INVALID_JSON` | 400 | El body no es un JSON válido |
| `INVALID_ID` | 400 | Un ID con formato inválido, en la ruta (`/api/orders/abc`) o en el body (`user`, `order`, `courier`) |
| `ROUTE_NOT_FOUND` | 404 | La ruta no existe |
| `DUPLICATE_KEY` | 409 | Un campo único ya existe en la base |
| `DATABASE_UNAVAILABLE` | 503 | La base de datos no responde |
| `INTERNAL_ERROR` | 500 | Error inesperado |
| `USER_NOT_FOUND` | 404 | El usuario no existe (también al crear un pedido para un usuario inexistente) |
| `EMAIL_ALREADY_REGISTERED` | 409 | El email ya está registrado |
| `INVALID_ROLE` | 400 | Rol inexistente |
| `ADMIN_ROLE_NOT_ALLOWED` | 403 | Intento de crear o ascender un administrador |
| `PRODUCT_NOT_FOUND` | 404 | El producto no existe |
| `PRODUCT_CODE_ALREADY_EXISTS` | 409 | Ya hay un producto con ese código |
| `INVALID_PRODUCT_STATUS` | 400 | Estado de producto inexistente |
| `INVALID_PRICE` | 400 | Precio negativo o no numérico |
| `SHIPPING_CONFIG_INVALID` | 500 | Falta la configuración del servicio de envíos |
| `ORDER_NOT_FOUND` | 404 | El pedido no existe |
| `INVALID_ORDER_STATUS` | 400 | Estado de pedido inexistente (por ejemplo `on_the_way`) |
| `INVALID_ORDER_PRIORITY` | 400 | Prioridad inexistente |
| `ORDER_OWNER_NOT_CLIENT` | 400 | Se intenta crear un pedido para un repartidor o un admin |
| `ORDER_STATUS_LOCKED` | 409 | Se intenta cambiar el estado de un pedido entregado o cancelado |
| `DELIVERY_NOT_FOUND` | 404 | La entrega no existe |
| `DELIVERY_ALREADY_EXISTS` | 409 | El pedido ya tiene una entrega |
| `INVALID_DELIVERY_STATUS` | 400 | Estado de entrega inexistente |
| `USER_NOT_COURIER` | 400 | Se intenta asignar como repartidor a un usuario que no tiene rol `courier` |
| `DELIVERY_COURIER_REQUIRED` | 409 | Se intenta pasar a `assigned`, `in_transit` o `delivered` una entrega sin repartidor |
| `DELIVERY_STATUS_LOCKED` | 409 | Se intenta modificar una entrega `delivered` o `cancelled` |
| `INVALID_MOCK_QUANTITY` | 400 | La cantidad de mocks no es un número entero (`abc`, `2.5`) |
| `NEGATIVE_MOCK_QUANTITY` | 400 | La cantidad de mocks es negativa |
| `MOCK_QUANTITY_OUT_OF_RANGE` | 400 | La cantidad de mocks está fuera del rango (1 a 100; 0 a 100 para `couriers` y `orders` del escenario) |
| `MOCK_SEED_FAILED` | 500 | Falló la carga de datos de prueba en MongoDB |
| `FILE_REQUIRED` | 400 | No se envió el archivo |
| `UNEXPECTED_FILE_FIELD` | 400 | El archivo se envió en otro campo, o se enviaron varios |
| `INVALID_DOCUMENT_TYPE` | 400 | El tipo de documento o de comprobante no existe |
| `FILE_TOO_LARGE` | 413 | El archivo supera los 5 MB |
| `INVALID_FILE_TYPE` | 415 | Formato no permitido, o el contenido no corresponde al formato declarado |
| `FILE_SAVE_ERROR` | 500 | El servidor no pudo guardar el archivo en el disco |

### Fallas durante la carga de mocks en MongoDB

- **Antes de cargar**, el seed verifica que haya conexión con la base. Si no la hay, responde enseguida `503 DATABASE_UNAVAILABLE`, sin intentar guardar nada.
- **Si la carga falla a mitad de camino** (por ejemplo, se guardaron los usuarios pero fallan los pedidos), el service borra lo que se llegó a guardar y responde `500 MOCK_SEED_FAILED` con el mensaje *"No se guardó ningún registro"*. Esto es posible porque los IDs se generan antes de insertar, así que se sabe exactamente qué borrar.
- Si además la base se cayó y no se pudo deshacer, el mensaje lo avisa y sugiere limpiar con `DELETE /api/mocks/seed`.

### Cómo probar los casos inválidos

Con el servidor levantado (`npm run dev`), desde Postman:

**Módulo de mocks**

| Petición | Respuesta esperada |
| --- | --- |
| `GET /api/mocks/users?qty=-5` | 400 `NEGATIVE_MOCK_QUANTITY` |
| `GET /api/mocks/users?qty=abc` | 400 `INVALID_MOCK_QUANTITY` |
| `GET /api/mocks/users?qty=2.5` | 400 `INVALID_MOCK_QUANTITY` |
| `GET /api/mocks/users?qty=0` | 400 `MOCK_QUANTITY_OUT_OF_RANGE` |
| `GET /api/mocks/users?qty=500` | 400 `MOCK_QUANTITY_OUT_OF_RANGE` |
| `GET /api/mocks/users?role=jefe` | 400 `INVALID_ROLE` |
| `GET /api/mocks/scenario?couriers=-1` | 400 `NEGATIVE_MOCK_QUANTITY` |
| `POST /api/mocks/seed?qty=-3` | 400 `NEGATIVE_MOCK_QUANTITY` |
| `POST /api/mocks/seed` con la base caída | 503 `DATABASE_UNAVAILABLE` |

Para probar la falla de base: con el servidor corriendo, pausá el cluster en Atlas (o cortá internet) y esperá unos segundos a que se pierda la conexión antes de llamar al seed.

**Usuarios y productos**

| Petición | Respuesta esperada |
| --- | --- |
| `GET /api/users/652f1c2b9b1e8a0012345678` | 404 `USER_NOT_FOUND` |
| `POST /api/users` con un email ya registrado | 409 `EMAIL_ALREADY_REGISTERED` |
| `POST /api/users` con `"role": "admin"` | 403 `ADMIN_ROLE_NOT_ALLOWED` |
| `POST /api/users` con `"role": "jefe"` | 400 `INVALID_ROLE` |
| `POST /api/users` con `{ "firstName": "Ana" }` | 400 `VALIDATION_ERROR` |
| `POST /api/users` con un body mal formado (`{mal json`) | 400 `INVALID_JSON` |
| `GET /api/products/652f1c2b9b1e8a0012345678` | 404 `PRODUCT_NOT_FOUND` |
| `GET /api/products/123` (ID con formato inválido) | 400 `INVALID_ID` |
| `POST /api/products` con `"price": -1` | 400 `INVALID_PRICE` |
| `POST /api/products` con un `code` repetido | 409 `PRODUCT_CODE_ALREADY_EXISTS` |

**Pedidos** (los tres casos del material del módulo)

| Petición | Respuesta esperada |
| --- | --- |
| `POST /api/orders` con un `user` que no existe | 404 `USER_NOT_FOUND` |
| `POST /api/orders` con `"user": "abc"` | 400 `INVALID_ID` |
| `GET /api/orders/abc` | 400 `INVALID_ID` |
| `POST /api/orders` sin `items` o sin dirección | 400 `VALIDATION_ERROR` |
| `PATCH /api/orders/:id/status` con `{ "status": "on_the_way" }` | 400 `INVALID_ORDER_STATUS` |
| `GET /api/orders/652f1c2b9b1e8a0012345678` | 404 `ORDER_NOT_FOUND` |
| `POST /api/orders` con el ID de un repartidor como `user` | 400 `ORDER_OWNER_NOT_CLIENT` |
| `PATCH /api/orders/:id/status` sobre un pedido `delivered` | 409 `ORDER_STATUS_LOCKED` |
| `GET /api/nada` | 404 `ROUTE_NOT_FOUND` |

Body de ejemplo para crear un pedido válido (reemplazá `user` por el `_id` de un usuario con rol `user`):

```json
{
  "user": "ID_DE_UN_USUARIO",
  "items": [{ "description": "Caja mediana", "quantity": 2, "unitPrice": 1500 }],
  "deliveryAddress": { "street": "Belgrano 120", "city": "Córdoba", "province": "Córdoba", "zipCode": "5000" },
  "priority": "high"
}
```

El pedido se crea siempre en estado `created` y con el `total` calculado por el service, aunque el body traiga otro `status` o `total`.

## Logging y monitoreo

La API usa **[Winston](https://github.com/winstonjs/winston)** como logger centralizado, con **[winston-daily-rotate-file](https://github.com/winstonjs/winston-daily-rotate-file)** para la rotación de archivos. Toda la configuración está en `src/config/logger.js`, y el resto del proyecto importa ese mismo logger: no queda ningún `console.log` en el código.

### Niveles

| Nivel | Prioridad | Para qué se usa en ShipNow |
| --- | --- | --- |
| `fatal` | 0 | Fallas críticas que impiden funcionar: falta una variable de entorno, no se puede conectar a MongoDB al arrancar, excepciones no capturadas |
| `error` | 1 | Errores inesperados del servidor (respuestas 5xx), fallas al cargar o deshacer mocks |
| `warning` | 2 | Errores esperados o de negocio (respuestas 4xx: pedido inexistente, cantidad de mocks inválida, ruta inexistente), conexión con MongoDB perdida, escenario de mocks sin repartidores |
| `info` | 3 | Hitos: servidor iniciado, conexión a MongoDB, pedido/usuario/producto creado, cambio de estado de un pedido, mocks generados o cargados |
| `http` | 4 | Cada petición HTTP: método, ruta, status y duración (`GET /api/orders 200 - 12.4 ms`) |
| `debug` | 5 | Detalle técnico: configuración del logger, intento de conexión, emails simulados |

Un registro se guarda si su nivel es igual o más grave que el nivel mínimo configurado. Por ejemplo, con nivel `info` se registran `info`, `warning`, `error` y `fatal`.

### Formato

Cada línea tiene fecha y hora, nivel y mensaje. Si hay datos de contexto se agregan en JSON al final, y si es un error se agrega el stack en las líneas siguientes:

```
2026-11-12 00:13:58 [info]    Conexión a MongoDB establecida {"database":"shipnow"}
2026-11-12 00:13:58 [info]    Servidor ShipNow escuchando en el puerto 8080 (entorno: development)
2026-11-12 00:14:00 [info]    Pedido creado correctamente: 6af52ef838316ebdd86d8ce4 {"userId":"6af52ef838316ebdd86d8ce1","total":200,"priority":"normal"}
2026-11-12 00:14:00 [http]    POST /api/orders 201 - 6.4 ms
2026-11-12 00:14:00 [warning] 404 ORDER_NOT_FOUND en GET /api/orders/652f1c2b9b1e8a0012345678: El pedido solicitado no existe
2026-11-12 00:14:00 [warning] 400 NEGATIVE_MOCK_QUANTITY en GET /api/mocks/users?qty=-5: El parámetro "qty" no puede ser negativo (valor recibido: -5)
```

En consola los niveles se muestran con colores; en los archivos, en texto plano.

### Comportamiento según el entorno

El nivel depende de `NODE_ENV`, la variable validada en `src/config/env.config.js` (módulo 1):

| Entorno | Consola y `combined` | Archivo de errores | Carpeta de los archivos |
| --- | --- | --- | --- |
| `development` | desde `debug` (todo) | `error` y `fatal` | `logs/` |
| `test` | desde `warning` (la consola queda en silencio) | `error` y `fatal` | `logs-test/` |
| `production` | desde `info` (sin `debug` ni `http`) | `error` y `fatal` | `logs/` |

Si la configuración es inválida (por ejemplo, falta `MONGODB_URI`), el servidor registra un `fatal` con el motivo, espera a que se escriba en el archivo y se detiene:

```
2026-11-12 00:13:36 [fatal]   El servidor no puede arrancar: Configuración inválida: faltan las variables de entorno MONGODB_URI. Revisá tu archivo .env (podés copiar .env.example como base).
```

### Archivos de logs y rotación

Los archivos se guardan en la carpeta `logs/`, en la raíz del proyecto. Los tests escriben en su propia carpeta, **`logs-test/`**, así sus logs no se mezclan con los de desarrollo:

| Archivo | Contenido | Rotación |
| --- | --- | --- |
| `logs/error-AAAA-MM-DD.log` | Solo `error` y `fatal` | Un archivo por día; se conservan 14 días; máximo 20 MB por archivo |
| `logs/combined-AAAA-MM-DD.log` | Todo lo que se registra según el nivel del entorno | Un archivo por día; se conservan 7 días; máximo 20 MB por archivo |

Al cambiar el día se crea un archivo nuevo, y los que superan los días de conservación se borran solos. Los archivos ocultos `.*-audit.json` los usa la librería para saber qué archivos borrar.

La carpeta se elige cuando se conoce el entorno (`configureLogger` en `src/config/logger.js`), porque Winston crea el archivo del día apenas se arma el transporte. Si la configuración falla al arrancar y todavía no se sabe el entorno, el `fatal` se registra en `logs/`.

### Qué se ignora en Git

```gitignore
logs/*
!logs/.gitkeep
logs-test/
```

Los archivos generados por la aplicación (y por los tests) no se suben al repositorio. Solo se versiona `logs/.gitkeep`, para que la carpeta exista en el repo.

### Endpoint de prueba del logger

`GET /api/loggerTest` es una herramienta interna (no es una funcionalidad del negocio). Genera un log de cada nivel, marcados con `[PRUEBA]`, y responde la configuración activa:

```json
{
  "status": "success",
  "payload": {
    "message": "Se registró un log de cada nivel. Revisá la consola y la carpeta logs/",
    "levels": ["fatal", "error", "warning", "info", "http", "debug"],
    "consoleLevel": "debug",
    "files": {
      "errors": "logs/error-AAAA-MM-DD.log (solo error y fatal, se conservan 14 días)",
      "combined": "logs/combined-AAAA-MM-DD.log (nivel debug en adelante, se conservan 7 días)"
    }
  }
}
```

**Cómo probarlo:**

1. Levantar el servidor con `npm run dev`.
2. Llamar a `GET http://localhost:8080/api/loggerTest` (desde Postman o el navegador).
3. En la **consola** aparecen los seis niveles.
4. En `logs/error-<fecha>.log` aparecen **solo** el `error` (con su stack) y el `fatal`.
5. En `logs/combined-<fecha>.log` aparecen los seis.
6. Para ver el cambio por entorno, poner `NODE_ENV=production` en el `.env`, reiniciar y repetir: la respuesta indica `"consoleLevel": "info"` y en la consola ya no aparecen `debug` ni `http`.

### Dónde se registra cada evento

| Evento | Nivel | Dónde |
| --- | --- | --- |
| Servidor iniciado | `info` | `server.js` |
| Configuración inválida / no se pudo conectar a MongoDB al arrancar | `fatal` | `server.js` |
| Excepción o promesa rechazada sin capturar | `fatal` | `server.js` |
| Conexión a MongoDB establecida / restablecida | `info` | `config/db.js` |
| Conexión con MongoDB perdida | `warning` | `config/db.js` |
| Cada petición HTTP | `http` | `middlewares/httpLogger.js` |
| Error esperado (4xx): pedido inexistente, cantidad de mocks inválida, ruta inexistente, etc. | `warning` | `middlewares/errorHandler.js` |
| Error inesperado del servidor (5xx), con stack | `error` | `middlewares/errorHandler.js` |
| Mocks generados / cargados / eliminados | `info` | `services/mocks.service.js` |
| Escenario de mocks sin repartidores | `warning` | `services/mocks.service.js` |
| No se pudo deshacer una carga parcial de mocks | `error` | `services/mocks.service.js` |
| Pedido creado / cambio de estado | `info` | `services/orders.service.js` |
| Entrega creada / cambio de estado / repartidor asignado | `info` | `services/deliveries.service.js` |
| Entrega creada sin repartidor | `warning` | `services/deliveries.service.js` |
| Usuario o producto creado | `info` | `services/users.service.js`, `services/products.service.js` |
| Documento de usuario cargado | `info` | `services/users.service.js` |
| Comprobante asociado a una entrega | `info` | `services/deliveries.service.js` |
| Intento de subir un tipo de archivo no permitido | `warning` | `config/upload.config.js`, `services/files.service.js` |
| Carga rechazada (falta el archivo, tipo inválido, tamaño, entidad inexistente) | `warning` | `middlewares/errorHandler.js` |
| Error al guardar un archivo en el disco | `error` | `middlewares/errorHandler.js` |

## Documentación de la API (Swagger)

La API está documentada con **OpenAPI 3** y se puede consultar y probar desde el navegador con **Swagger UI**.

| Qué | Dónde |
| --- | --- |
| Documentación interactiva | `http://localhost:8080/api/docs` |
| Especificación en JSON | `http://localhost:8080/api/docs.json` |

### Cómo acceder

1. Levantar el servidor: `npm install` y `npm run dev` (con el `.env` configurado, ver [Cómo correr el proyecto](#cómo-correr-el-proyecto)).
2. Abrir `http://localhost:8080/api/docs` en el navegador (si cambiaste `PORT` en el `.env`, usá ese puerto).
3. Elegir un endpoint, tocar **Try it out**, completar los datos y tocar **Execute**. La petición se hace contra tu servidor local y se ve la respuesta real.

### Qué está documentado

La documentación está agrupada por tags. Están documentados **todos** los endpoints de la API (32 operaciones):

| Tag | Endpoints | Qué cubre |
| --- | --- | --- |
| **Users** | 6 | Alta, consulta, edición y baja de clientes y repartidores; carga de documentos |
| **Products** | 6 | CRUD de productos y cotización de envío |
| **Orders** | 4 | Crear, listar, consultar y cambiar el estado de pedidos |
| **Deliveries** | 6 | Crear la entrega de un pedido, listar, consultar, cambiar estado, asignar repartidor y asociar comprobantes |
| **Mocks** | 8 | Datos simulados (sin guardar), carga de datos de prueba en MongoDB y limpieza |
| **Logger** | 1 | `GET /api/loggerTest`: herramienta de validación del logger, no es una funcionalidad de negocio |
| **Health** | 1 | Estado del servidor |

Cada endpoint indica método, ruta, descripción, parámetros, body esperado (con ejemplo), respuesta exitosa y los errores que puede devolver, con el código real del diccionario de errores (por ejemplo `ORDER_NOT_FOUND` o `NEGATIVE_MOCK_QUANTITY`).

### Schemas reutilizables

Están definidos en `src/docs/components.yaml` y se ven al final de Swagger UI, en la sección **Schemas**:

- **Respuestas:** `SuccessResponse` y `ErrorResponse`.
- **Entidades:** `User`, `Product`, `Order`, `OrderItem`, `Address`, `Delivery`.
- **Bodies de entrada:** `UserInput`, `UserUpdate`, `ProductInput`, `OrderInput`, `OrderStatusInput`, `DeliveryInput`, `DeliveryStatusInput`, `DeliveryCourierInput`, `MockScenarioInput`.
- **Mocks:** `MockUser`, `MockOrder`, `MockDelivery`.
- **Archivos:** `FileMetadata`, `UserDocument`, `DeliveryProof`.

### Cómo está organizado

- `src/config/swagger.js`: **solo configuración** (información general, servidor local, tags y montaje de Swagger UI). Usa `swagger-jsdoc` y `swagger-ui-express`.
- `src/docs/*.yaml`: la documentación, un archivo por módulo (`users.yaml`, `products.yaml`, `orders.yaml`, `deliveries.yaml`, `mocks.yaml`, `logger.yaml`, `health.yaml`) más `components.yaml` con los schemas, parámetros y respuestas compartidas.
- Los archivos de `routes/` no tienen nada de Swagger: siguen solo conectando cada path con su controller.

### Aclaraciones para probar

- **Sin autenticación:** ningún endpoint requiere token ni login.
- **Orden sugerido para probar el flujo completo:**
  1. `POST /api/users` para crear un cliente (rol `user`) y otro con `"role": "courier"`. Guardar los dos `_id`.
  2. `POST /api/orders` con el `_id` del cliente en `user`.
  3. `POST /api/deliveries` con el `_id` del pedido en `order`.
  4. `PATCH /api/deliveries/{id}/courier` con el `_id` del repartidor.
  5. `PATCH /api/deliveries/{id}/status` con `in_transit` y después `delivered`.
- **Atajo:** `POST /api/mocks/seed/scenario` carga clientes, repartidores, pedidos y entregas ya relacionados, y `GET /api/users`, `/api/orders` y `/api/deliveries` devuelven sus IDs. Al terminar, `DELETE /api/mocks/seed` los borra.
- **IDs:** un ID con formato inválido (por ejemplo `abc`) responde `400 INVALID_ID`; un ID con formato correcto que no existe responde `404` (por ejemplo `USER_NOT_FOUND`). Para probar el 404, usá un ID válido inventado como `652f1c2b9b1e8a0012345678`.
- **Mocks:** los endpoints de `/api/mocks` solo existen con `NODE_ENV` distinto de `production`. En producción siguen apareciendo en la documentación, pero responden `404 ROUTE_NOT_FOUND`.
- **Errores 500 y 503:** cualquier endpoint puede responder `500 INTERNAL_ERROR` ante una falla inesperada, o `503 DATABASE_UNAVAILABLE` si MongoDB no responde.

### Evidencia: Swagger funcionando

**Portada:** nombre, versión, descripción, propósito y servidor local.

![Portada de Swagger](docs/screenshots/04-swagger-portada.png)

**Try it out:** `GET /api/mocks/users` con su descripción y sus parámetros (`qty` y `role`), listo para ejecutar desde el navegador.

![Try it out en GET /api/mocks/users](docs/screenshots/05-swagger-try-it-out.png)

**Respuesta real del servidor:** `200` con tres usuarios simulados.

![Respuesta 200 de GET /api/mocks/users](docs/screenshots/06-swagger-respuesta-200.png)

**Respuestas documentadas:** el `200` y el `400`, con los cuatro códigos de error posibles y un ejemplo de cada uno.

![Respuestas documentadas de GET /api/mocks/users](docs/screenshots/07-swagger-respuestas-documentadas.png)

### Reglas de las entregas

- Cada pedido puede tener **una sola** entrega.
- Con repartidor, la entrega nace `assigned`; sin repartidor, `pending`.
- El repartidor tiene que ser un usuario con rol `courier`.
- Los estados `assigned`, `in_transit` y `delivered` requieren repartidor.
- Al pasar a `delivered` se completa `deliveredAt`.
- Una entrega `delivered` o `cancelled` ya no se puede modificar.
- El código de seguimiento (`trackingCode`) lo genera la API.

## Carga de archivos (Multer)

La API permite subir **documentos de usuarios** (DNI, licencia de conducir, comprobante de domicilio) y **comprobantes de entrega** (remito firmado, firma del destinatario, foto del paquete). Los archivos se reciben como `multipart/form-data` con [Multer](https://github.com/expressjs/multer), se validan, se guardan en carpetas del servidor y quedan asociados a su entidad: en MongoDB se guardan **solo los metadatos**, nunca el archivo.

### Endpoints

| Método | Ruta | Campo del archivo | Campos adicionales | Entidad |
| --- | --- | --- | --- | --- |
| POST | `/api/users/:id/documents` | `document` | `documentType` (**obligatorio**): `identity`, `driver_license` o `proof_of_address` | Usuario → `documents` |
| POST | `/api/deliveries/:id/proofs` | `proof` | `documentType` (opcional, por defecto `delivery_receipt`): `delivery_receipt`, `recipient_signature` o `package_photo` | Entrega → `proofs` |

- **Formatos aceptados:** PDF, JPG y PNG. **Tamaño máximo:** 5 MB. **Un archivo** por solicitud.
- Ambos responden `201` con los metadatos del archivo y la entidad actualizada:

```json
{
  "status": "success",
  "message": "Documento cargado correctamente",
  "payload": {
    "document": {
      "_id": "6b0aecc642d19f2799a938a6",
      "originalName": "licencia.pdf",
      "fileName": "6b0aecbaf8d24ebbf2655f21-1795878086528-6b7e6e7f.pdf",
      "path": "uploads/users/licenses/6b0aecbaf8d24ebbf2655f21-1795878086528-6b7e6e7f.pdf",
      "mimeType": "application/pdf",
      "size": 184320,
      "documentType": "driver_license",
      "uploadedAt": "2026-11-28T15:01:26.536Z"
    },
    "user": { "_id": "6b0aecbaf8d24ebbf2655f21", "firstName": "Ana", "documents": [ "..." ] }
  }
}
```

### Cómo probarlo

Desde **Swagger** (`/api/docs`): abrir el endpoint, **Try it out**, pegar el ID, elegir el archivo con **Choose File** y el tipo en el desplegable.

Desde **Postman**: método `POST`, pestaña **Body → form-data**; agregar la clave `document` (o `proof`) de tipo **File** con el archivo, y la clave `documentType` de tipo **Text**.

Con **curl**:

```bash
curl -X POST http://localhost:8080/api/users/<ID>/documents -F "documentType=identity" -F "document=@dni.pdf"
curl -X POST http://localhost:8080/api/deliveries/<ID>/proofs -F "proof=@firma.png"
```

### Estructura de carpetas

```
uploads/                    # Definida en UPLOADS_DIR (por defecto "uploads"); en testing es "uploads-test"
├── tmp/                    # Archivos recién recibidos, todavía sin validar
├── users/
│   ├── documents/          # DNI y comprobantes de domicilio
│   └── licenses/           # Licencias de conducir
└── deliveries/
    └── proofs/             # Comprobantes de entrega
```

Las carpetas se crean solas al arrancar el servidor. `uploads/` y `uploads-test/` están en el **`.gitignore`**: los archivos subidos nunca van al repositorio. Tampoco se sirven como archivos públicos, porque son documentos personales.

### Configuración centralizada

Toda la configuración de Multer está en **`src/config/upload.config.js`**; los routers no configuran nada, solo usan el middleware:

```js
router.post('/:id/documents', uploadFile(UPLOADS.FIELDS.USER_DOCUMENT), usersController.uploadDocument);
```

| Qué | Cómo |
| --- | --- |
| **Dónde se guarda** | Primero en `uploads/tmp`. El service lo mueve a su carpeta final recién cuando la entidad existe y los datos son válidos |
| **Cómo se nombra** | `<id de la entidad>-<timestamp>-<aleatorio>.<extensión>`. Nunca se usa el nombre original (se guarda solo como metadato) |
| **Tipos aceptados** | El tipo MIME tiene que ser PDF, JPG o PNG **y** la extensión tiene que corresponder. Además, el service lee los primeros bytes del archivo para verificar que el contenido sea realmente de ese formato (un `.exe` renombrado a `.pdf` se rechaza) |
| **Tamaño máximo** | 5 MB (`UPLOADS.MAX_FILE_SIZE` en `constants/index.js`) |
| **Errores de carga** | `src/middlewares/uploadFile.js` traduce los errores de Multer (`LIMIT_FILE_SIZE`, `LIMIT_UNEXPECTED_FILE`...) a errores del diccionario |

Los tipos de documento, los campos, las carpetas y los formatos permitidos son constantes en `src/constants/index.js` (`USER_DOCUMENT_TYPES`, `PROOF_TYPES` y `UPLOADS`).

### Cómo se reparte en las capas

```
Router  →  uploadFile (Multer)  →  Controller  →  Service  →  Repository
               deja el archivo        lee req.file    valida, verifica la      users / deliveries: guardan los metadatos
               en uploads/tmp         y req.body      entidad y decide la      files: mueve y borra archivos en el disco
                                                      carpeta
```

1. **Multer** recibe el archivo, controla tipo, tamaño y campo, y lo deja en `uploads/tmp`.
2. **El service** (`uploadDocument` en usuarios, `addProof` en entregas) valida que haya archivo, el tipo de documento y el contenido real; verifica que la entidad exista; mueve el archivo a su carpeta y guarda los metadatos con `$push`.
3. **Si algo falla en cualquier paso, el archivo se borra**. Nunca queda un archivo en el servidor sin estar asociado a una entidad. Lo mismo al eliminar un usuario: sus documentos se borran del disco.

`src/services/files.service.js` tiene las reglas comunes a cualquier carga, y `src/repositories/files.repository.js` es el único lugar que usa el sistema de archivos (si mañana los archivos pasan a la nube, solo cambia ese repositorio).

### Qué se guarda en la base

Solo metadatos (schema compartido en `src/models/fileMetadata.schema.js`):

| Campo | Ejemplo |
| --- | --- |
| `originalName` | `licencia.pdf` |
| `fileName` | `6b0aecbaf8d24ebbf2655f21-1795878086528-6b7e6e7f.pdf` |
| `path` | `uploads/users/licenses/6b0aecbaf8d24ebbf2655f21-1795878086528-6b7e6e7f.pdf` |
| `mimeType` | `application/pdf` |
| `size` | `184320` (bytes) |
| `documentType` | `driver_license` |
| `uploadedAt` | `2026-11-28T15:01:26.536Z` |

### Errores

Todos responden con el formato general de la API (`{ status: "error", statusCode, error, message }`):

| Caso | Código | Status |
| --- | --- | --- |
| No se envió el archivo | `FILE_REQUIRED` | 400 |
| El archivo vino en otro campo (o vinieron varios) | `UNEXPECTED_FILE_FIELD` | 400 |
| Falta `documentType` (documentos de usuario) | `VALIDATION_ERROR` | 400 |
| `documentType` inexistente | `INVALID_DOCUMENT_TYPE` | 400 |
| ID con formato inválido | `INVALID_ID` | 400 |
| El usuario o la entrega no existen | `USER_NOT_FOUND` / `DELIVERY_NOT_FOUND` | 404 |
| Más de 5 MB | `FILE_TOO_LARGE` | 413 |
| Formato no permitido o contenido falso | `INVALID_FILE_TYPE` | 415 |
| No se pudo guardar en el disco | `FILE_SAVE_ERROR` | 500 |

### Evidencia: carga desde Swagger

Carga correcta de un DNI en PDF (`201`): el archivo queda en `uploads/users/documents` con un nombre generado y el usuario devuelve sus metadatos en `documents`.

![POST /api/users/{id}/documents con un PDF: 201](docs/screenshots/08-swagger-carga-documento-201.png)

Intento de subir un `.txt` (`415 INVALID_FILE_TYPE`), con el formato de error de toda la API. No queda ningún archivo guardado y el intento se registra como `warning` en el log.

![POST /api/users/{id}/documents con un .txt: 415](docs/screenshots/09-swagger-carga-tipo-invalido-415.png)

### Cómo se cumple cada criterio de la consigna (Módulo 7)

| Criterio | Dónde está | Cómo se verifica |
| --- | --- | --- |
| Multer con configuración centralizada (destino, nombres, tipos, tamaño, errores) | `src/config/upload.config.js` y `src/middlewares/uploadFile.js` | Los routers solo usan `uploadFile(campo)`; tests de 413, 415 y campo incorrecto |
| Estructura de carpetas por tipo, ignorada en Git | `uploads/users/documents`, `uploads/users/licenses`, `uploads/deliveries/proofs` (`UPLOADS.FOLDERS` en `src/constants/index.js`); `uploads/` en `.gitignore` | Test "guarda la licencia en la carpeta de licencias"; `git status` no muestra archivos subidos |
| Validaciones conectadas al sistema de errores (archivo, tipo, tamaño, campo, tipo de documento) | `src/services/files.service.js`, `src/errors/errorDictionary.js`, `src/errors/customErrors.js` | `tests/uploads.test.js`: `FILE_REQUIRED`, `INVALID_FILE_TYPE`, `FILE_TOO_LARGE`, `UNEXPECTED_FILE_FIELD`, `INVALID_DOCUMENT_TYPE` |
| Endpoint de documentos de usuario | `POST /api/users/:id/documents` → `usersService.uploadDocument` | Test de carga correcta (201) y de usuario inexistente (404); captura de Swagger arriba |
| Endpoint de comprobantes de una operación | `POST /api/deliveries/:id/proofs` → `deliveriesService.addProof` | Tests de comprobante (201) y de entrega inexistente (404) |
| En la base solo metadatos | `src/models/fileMetadata.schema.js` (usado en `User.documents` y `Delivery.proofs`) | El test de carga correcta verifica que el documento guardado tenga solo esos campos |
| Errores específicos con el formato general | Diccionario de errores + `middlewares/errorHandler.js` | Cada test de error valida `{ status, statusCode, error, message }` |
| Logger: carga exitosa, error, tipo no permitido, comprobante asociado | `users.service.js`, `deliveries.service.js`, `upload.config.js`, `files.service.js`, `errorHandler.js` | Test "registra en el logger la carga exitosa y el intento de tipo no permitido"; tabla de [Logging](#dónde-se-registra-cada-evento) |
| Swagger como multipart/form-data | `src/docs/users.yaml`, `src/docs/deliveries.yaml`, schemas en `components.yaml` | Test de `docs.test.js` que revisa el campo binario, los tipos permitidos y las respuestas; capturas arriba |
| Tests funcionales (carga correcta, sin archivo, tipo inválido, entidad inexistente) | `tests/uploads.test.js` (18 tests) | `npm test` → 81 passing (captura en [Testing](#testing)) |
| Repo sin `node_modules` ni uploads | `.gitignore` | `node_modules`, `uploads/`, `uploads-test/` y `logs-test/` están ignorados |

## Testing

La API tiene una suite de **81 tests funcionales automatizados** que prueban los endpoints de punta a punta: hacen peticiones HTTP reales a la app y verifican el status, la estructura del body y el formato de error. Cubren un caso exitoso y al menos uno de error por cada endpoint, y todos los módulos documentados en Swagger (usuarios, pedidos, entregas, productos, mocks, logger y carga de archivos), incluido el `400 INVALID_ID` ante IDs con formato inválido.

### Herramientas

| Herramienta | Para qué se usa |
| --- | --- |
| [Mocha](https://mochajs.org/) | Organiza y ejecuta los tests (`describe`, `it`, hooks `before`/`beforeEach`/`after`) |
| [Chai](https://www.chaijs.com/) | Valida los resultados (`expect(...).to.equal(...)`) |
| [Supertest](https://github.com/ladjs/supertest) | Hace las peticiones HTTP a la app de Express sin levantar el servidor |
| [mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server) | Levanta un MongoDB en memoria, aislado y descartable, para cada corrida |
| [cross-env](https://github.com/kentcdodds/cross-env) | Define `NODE_ENV=test` en el script, igual en Windows, Linux y Mac |

### Cómo ejecutar los tests

```bash
npm install
npm test
```

No hace falta levantar el servidor, tener un `.env` ni una base de datos: `npm test` arma todo lo necesario. La primera vez se descarga el binario de MongoDB que usa la base en memoria (unos 100 MB), por eso puede tardar un poco más.

Resultado esperado (la suite completa en verde):

![npm test: 81 passing](docs/screenshots/10-tests-81-passing.png)

### Base de datos de testing

**No se necesita una base de datos externa.** Al empezar, los tests levantan un MongoDB **en memoria** con la base `shipnow_test`. Está totalmente separada de la de desarrollo, empieza vacía en cada corrida y desaparece al terminar. Nunca se tocan datos reales.

Si preferís usar una base propia (por ejemplo, una base de testing en Atlas), definí `MONGODB_URI` como variable del sistema antes de correr los tests:

```powershell
# PowerShell
$env:MONGODB_URI="mongodb+srv://usuario:clave@cluster.mongodb.net/shipnow_test"; npm test
```

Por seguridad, los tests **se niegan a correr** si el nombre de la base no contiene `test`, porque borran los datos que generan.

### Variables de entorno

El entorno de testing tiene sus propias variables, en el archivo **`.env.test`**. Se carga solo cuando `NODE_ENV=test`, es decir, con `npm test`. Se sube al repositorio porque no tiene secretos:

| Variable | Valor en testing | Comentario |
| --- | --- | --- |
| `NODE_ENV` | `test` | La define el script `npm test` |
| `PORT` | `8081` | Solo se usa en la información de Swagger; los tests no abren ningún puerto |
| `SHIPPING_API_KEY` | `test_shipping_key` | Valor de prueba |
| `MONGODB_URI` | *(no se define)* | La genera la base en memoria. Opcionalmente, se puede definir como variable del sistema |

En el entorno de testing:
- La consola del logger queda en silencio, para no mezclar los logs con el reporte de Mocha. Los archivos siguen registrando, pero en **`logs-test/`**: la carpeta `logs/` de desarrollo no se toca.
- Los archivos subidos van a **`uploads-test/`**, que se borra antes de cada test de carga y al terminar.
- Los endpoints de mocks están disponibles, igual que en desarrollo.

### Cómo está organizado

```
.mocharc.json             # Configuración de Mocha: qué archivos correr, setup global y timeout
.env.test                 # Variables del entorno de testing
tests/
├── setup.js              # Base en memoria + hooks globales: conectar, verificar que la base es de testing, desconectar
├── helpers/
│   ├── api.js            # Cliente de Supertest y validaciones comunes (formato de éxito y de error)
│   ├── db.js             # Limpieza de la base de testing
│   ├── files.js          # Archivos de prueba en memoria (PDF, PNG), limpieza de uploads-test y captura de logs
│   └── fixtures.js       # Datos de prueba controlados (clientes, repartidores, pedidos, entregas y productos)
├── users.test.js
├── orders.test.js
├── deliveries.test.js
├── products.test.js
├── mocks.test.js
├── logger.test.js
├── uploads.test.js
├── docs.test.js
└── errors.test.js
```

La app de Express (`src/app.js`) está separada del levantamiento del servidor (`src/server.js`): los tests importan `app` y Supertest la usa directamente, sin abrir un puerto.

### Datos de prueba y limpieza

- **Datos controlados y repetibles:** cada test crea lo que necesita dentro de la base de testing. Por ejemplo, antes de probar un pedido se crea un cliente válido. Los datos se arman con los generadores del módulo de mocks, así tienen la misma forma que los reales. Nunca se usan datos cargados a mano.
- **Limpieza:** cada archivo vacía todas las colecciones en un hook `beforeEach`, así cada test arranca con la base vacía y no depende del resultado de otros tests ni del orden en que se ejecutan. Al terminar la suite, `afterAll` vuelve a limpiar y desconecta.
- La suite pasa **dos veces seguidas** sin borrar nada a mano, y cada archivo también pasa si se lo corre solo.

### Qué módulos están cubiertos

| Archivo | Tests | Casos exitosos | Casos de error |
| --- | --- | --- | --- |
| `users.test.js` | 3 | `GET /api/users` lista los usuarios sin exponer la contraseña | Usuario inexistente → 404 `USER_NOT_FOUND`; ID con formato inválido → 400 `INVALID_ID` |
| `orders.test.js` | 10 | Listar pedidos; crear un pedido válido (estado `created` y total calculado); consultar por ID; actualizar el estado | Datos incompletos → 400 `VALIDATION_ERROR`; pedido inexistente → 404 `ORDER_NOT_FOUND`; estado inválido (`on_the_way`) → 400 `INVALID_ORDER_STATUS`; ID inválido en la ruta y en el `user` del body → 400 `INVALID_ID` |
| `deliveries.test.js` | 26 | Crear una entrega `pending` o `assigned` con código de seguimiento; listar y consultar con el pedido y el repartidor; llevarla hasta `delivered` (con `deliveredAt`); cancelarla; asignar repartidor | Entrega duplicada (409); datos incompletos o fecha inválida (400); pedido o repartidor inexistentes (404); usuario que no es repartidor (400 `USER_NOT_COURIER`); estado inválido (400 `INVALID_DELIVERY_STATUS`); repartidor requerido (409); entrega finalizada (409); ID inválido (400 `INVALID_ID`) |
| `products.test.js` | 14 | Listado con y sin stock; alta con estado calculado según el stock; consulta; edición; baja; cotización de envío | Datos incompletos (400); precio inválido (400 `INVALID_PRICE`); código repetido (409); estado inválido (400); producto inexistente (404); ID inválido (400 `INVALID_ID`) |
| `mocks.test.js` | 5 | Usuarios y pedidos simulados (forma, roles, estados, prioridades y total válidos, sin guardarse); carga de usuarios de prueba en MongoDB | Cantidad negativa → 400 `NEGATIVE_MOCK_QUANTITY`; cantidad no numérica → 400 `INVALID_MOCK_QUANTITY` |
| `logger.test.js` | 1 | `GET /api/loggerTest` responde los seis niveles y la configuración del entorno | — |
| `uploads.test.js` | 18 | Carga de un documento (archivo en su carpeta, solo metadatos en la base); licencia en `users/licenses`; comprobante de entrega con tipo por defecto y con tipo indicado; el logger registra la carga y el intento de tipo no permitido; al borrar un usuario se borran sus archivos | Falta el archivo → 400 `FILE_REQUIRED`; tipo de documento inválido → 400 `INVALID_DOCUMENT_TYPE`; falta el tipo → 400 `VALIDATION_ERROR`; usuario o entrega inexistente → 404; ID inválido → 400 `INVALID_ID`; formato no permitido o contenido falso → 415 `INVALID_FILE_TYPE`; más de 5 MB → 413 `FILE_TOO_LARGE`; campo incorrecto → 400 `UNEXPECTED_FILE_FIELD`. En cada error se verifica que no quede ningún archivo guardado |
| `docs.test.js` | 3 | Swagger UI abre en `/api/docs`; `/api/docs.json` tiene la información general, los tags y los schemas; los endpoints de carga están documentados como multipart/form-data | — |
| `errors.test.js` | 1 | — | Ruta inexistente → 404 `ROUTE_NOT_FOUND` |

Cada test valida el **status HTTP** y la **estructura del body**: las respuestas exitosas tienen `{ status: "success", payload }` con las propiedades esperadas, y los errores tienen exactamente `{ status: "error", statusCode, error, message }` con el código del diccionario de errores. Son los mismos códigos que documenta Swagger para cada caso, así que cada comportamiento documentado de estos módulos tiene su test.
