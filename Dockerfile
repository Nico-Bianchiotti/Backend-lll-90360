# ===== ShipNow API - imagen de producción =====
# Construir:  docker build -t shipnow-api .
# Ejecutar:   docker run --init --env-file .env.production -p 8080:8080 shipnow-api
# (ver la sección "Producción y Docker" del README)

# Imagen oficial de Node 22 sobre Alpine Linux: liviana y con la versión que pide el proyecto (20.19 o superior)
FROM node:22-alpine

# Valores por defecto dentro del contenedor (se pueden pisar con --env-file o -e)
ENV NODE_ENV=production \
    PORT=8080

WORKDIR /app

# 1. Dependencias. Se copian primero los package*.json para que Docker reutilice esta capa
#    mientras no cambien las dependencias. Solo las de producción (sin Mocha, Chai, nodemon...).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# 2. Código de la aplicación (incluye src/docs, la documentación de Swagger).
#    Nada más: tests, logs, uploads, .env y .git quedan afuera (ver .dockerignore).
COPY src ./src

# 3. Carpetas donde la app escribe, con dueño el usuario "node" (sin privilegios de root)
RUN mkdir -p uploads logs && chown -R node:node uploads logs
USER node

# Puerto en el que escucha la API dentro del contenedor
EXPOSE 8080

# Docker consulta el health check cada 30 s: si falla 3 veces, marca el contenedor como "unhealthy"
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:' + (process.env.PORT || 8080) + '/api/health').then((res) => process.exit(res.ok ? 0 : 1)).catch(() => process.exit(1))"

# Arranca la API: es el mismo comando que el script "start" del package.json (node src/server.js).
# Se llama directo a node (y no a "npm start") porque npm no reenvía la señal de apagado de
# "docker stop": así la app recibe SIGTERM y cierra en orden (termina las peticiones y cierra la base).
CMD ["node", "src/server.js"]
