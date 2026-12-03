# HUDA backend (Express 5). Контекст сборки — корень репозитория: docker build -f docker/backend.Dockerfile .
# Этап 1: production-зависимости (embedded-postgres — devDependency и в образ не попадает)
FROM node:24-alpine AS deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Этап 2: минимальный runtime без исходников клиента и тестов
FROM node:24-alpine
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=deps /app/server/node_modules ./server/node_modules
COPY server/package.json ./server/package.json
COPY server/src ./server/src
COPY server/migrations ./server/migrations
COPY content ./content
RUN chown -R node:node /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# При старте: подключение к БД → миграции → импорт content/ (если база пуста) → создание администратора из ADMIN_EMAIL/ADMIN_PASSWORD
# SIGTERM обрабатывается приложением (корректное закрытие сервера и пула соединений); в compose включён init: true.
CMD ["node", "server/src/index.js"]
