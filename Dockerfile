FROM --platform=$BUILDPLATFORM node:22.23.5-alpine AS build-frontend

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
ARG VITE_ENABLE_PWA
ENV VITE_ENABLE_PWA=$VITE_ENABLE_PWA
# Vite emits into ../backend/dist/public (see frontend/vite.config.ts)
RUN npm run build

FROM --platform=$BUILDPLATFORM node:22.23.5-alpine AS build-backend

WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci

COPY backend/ ./
RUN npm run build
RUN npm ci --omit=dev --ignore-scripts

FROM node:22.23.5-alpine

WORKDIR /app

COPY --from=build-backend /app/backend/node_modules ./backend/node_modules
COPY backend/package.json ./backend/
COPY --from=build-backend /app/backend/dist ./backend/dist
COPY --from=build-frontend /app/backend/dist/public ./backend/dist/public

ENV NODE_ENV=production
EXPOSE 3000

WORKDIR /app/backend
CMD ["node", "dist/server.js"]
