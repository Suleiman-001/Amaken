# syntax=docker/dockerfile:1
FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# 1. Dependencies first: this layer is only rebuilt when package*.json changes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# 2. Then the source code: this changes often, but it's cheap to rebuild
COPY . .

# 3. Don't run as root
USER node

EXPOSE 8080
CMD ["node", "bin/www"]