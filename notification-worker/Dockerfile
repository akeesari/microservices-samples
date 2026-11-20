# The notification worker (chapter 17): a Node.js process that consumes
# OrderPlaced events from RabbitMQ. No password in this image: RABBITMQ_URL
# is passed when the container starts.
FROM node:24-alpine

WORKDIR /app

# Install dependencies first so this layer is cached until the package files change
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src/ ./src/

ENV NODE_ENV=production
# Health endpoints only (/health/live, /health/ready); the worker has no API
EXPOSE 3001
USER node
CMD ["node", "src/worker.js"]
