# JobHunter AI WhatsApp Gateway — Lightweight Pure-Node Baileys Microservice (No Chromium)
FROM node:20-alpine

ENV NODE_ENV=production

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY index.js ./

# Persistent Baileys multi-file session directory (mounted via volume in docker-compose)
RUN mkdir -p /app/auth_info

EXPOSE 3001

CMD ["node", "index.js"]
