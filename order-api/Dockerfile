FROM node:24-alpine

WORKDIR /app

# Install dependencies first so this layer is cached until the package files change
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src/ ./src/

ENV NODE_ENV=production
EXPOSE 3000
USER node
CMD ["node", "src/server.js"]
