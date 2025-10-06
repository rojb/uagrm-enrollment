FROM node:22-alpine as builder

# cd app
WORKDIR /usr/src/app

# Copiar dependencias
COPY package*.json ./

# Instalar dependencias
RUN npm install

# Copiar el resto del código
COPY . .

# Compilar la aplicación
RUN npm run build

# Etapa 2: runtime
FROM node:22-alpine

WORKDIR /usr/src/app

# Copiar solo lo necesario del builder
COPY --from=builder /usr/src/app/package*.json ./
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/node_modules ./node_modules

# Exponer el puerto (Nest usa 3000 por defecto)
EXPOSE 3000

# Comando de inicio
CMD ["node", "dist/main"]