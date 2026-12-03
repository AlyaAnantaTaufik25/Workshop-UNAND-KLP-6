# SIM Workshop UNAND — SATU container aplikasi: backend Express sekaligus menyajikan frontend React.
# Build:  docker build -t workshop-unand .      (atau: docker compose up -d --build)

# ── 1) Build frontend (React/Vite) ─────────────────────────
FROM node:22-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
# API diakses dari origin yang sama → cookie sesi first-party, tanpa CORS
ENV VITE_API_BASE_URL=/api/v1
RUN npm run build

# ── 2) Server produksi (API + berkas frontend) ─────────────
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/backend

COPY backend/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY backend/src ./src
COPY backend/database ./database
COPY backend/assets ./assets
COPY --from=frontend /app/frontend/dist /app/frontend/dist

# Berkas unggahan disimpan di volume agar tidak hilang saat container diganti
RUN mkdir -p /app/backend/uploads && chown -R node:node /app
ENV UPLOAD_DIR=/app/backend/uploads
VOLUME ["/app/backend/uploads"]

USER node
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/api/v1/health >/dev/null || exit 1

# Terapkan migrasi baru (data lama aman), isi demo bila kosong (SEED_DEMO=true), lalu jalankan server
CMD ["sh", "-c", "node database/bootstrap.js && node src/server.js"]
