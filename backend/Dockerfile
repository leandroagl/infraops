# Stage 1: build
FROM node:24-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: production
FROM node:24-alpine AS production
# su-exec: el entrypoint arranca como root solo para ajustar permisos del volumen de avatares
# y después corre la app como el usuario sin privilegios "node".
RUN apk add --no-cache python3 py3-pip su-exec && \
    pip3 install --no-cache-dir pyVmomi==8.0.3.0.1 --break-system-packages
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY collectors/ ./collectors/
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh && mkdir -p uploads/avatars && chown -R node:node uploads
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
