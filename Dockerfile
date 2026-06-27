FROM node:22-bookworm-slim

WORKDIR /app

# Install production dependencies (cached unless package files change)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy application source
COPY server.js ./

ENV NODE_ENV=production
ENV PROXY_PORT=3000
EXPOSE 3000

CMD ["node", "server.js"]
