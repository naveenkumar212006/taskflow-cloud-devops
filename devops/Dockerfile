FROM node:24-alpine

WORKDIR /app

# Copy backend dependencies first for layer caching
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev

# Copy application source
COPY backend ./backend
COPY frontend ./frontend

WORKDIR /app/backend

ENV NODE_ENV=production
ENV PORT=5001

EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:5001/api/health || exit 1

CMD ["node", "server.js"]
