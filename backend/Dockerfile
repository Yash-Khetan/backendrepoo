# Stage 1: Build & Dependencies
FROM node:20-alpine AS builder

WORKDIR /usr/src/app

# Install dependencies first (for aggressive Docker caching)
COPY package*.json ./
RUN npm ci

# Copy the remaining application source code
COPY . .


# Stage 2: Production Container (Scalable & Secure)
FROM node:20-alpine

WORKDIR /usr/src/app

# SECURITY: Run under a non-root user for OWASP compliance
RUN chown -R node:node /usr/src/app
USER node

# Copy ONLY the essential files and dependencies from the builder
COPY --from=builder /usr/src/app/package*.json ./
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/index.js ./index.js
COPY --from=builder /usr/src/app/src ./src
COPY --from=builder /usr/src/app/controllers ./controllers
COPY --from=builder /usr/src/app/routes ./routes
COPY --from=builder /usr/src/app/middlewares ./middlewares

# Expose standard port
EXPOSE 5000

# Start command using pure Node (Never use Nodemon inside a scalable container)
CMD ["node", "index.js"]
