# DOCKER_GUIDE — HUDA

> **Статус:** сборка, запуск, регистрация с письмом, сброс пароля и лимиты по реальному IP проверяются в GitHub Actions (`.github/workflows/docker.yml`) на каждом push в ветку feature. На компьютере разработки (Windows 11) Docker Desktop установлен, но движок не стартует, пока не установлен WSL 2 (шаг 1 ниже), поэтому локально compose не запускался: проверка идёт в GitHub Actions.

## Архитектура
```
Браузер → proxy (nginx :8080) ─┬─ /     → frontend (nginx, статический React, fallback на index.html)
                               └─ /api/ → backend (Express :3000) → db (PostgreSQL 17, том pgdata)
```
Сеть `data` — internal (только db и backend), у БД нет публикуемых портов; наружу публикуется только proxy. Multi-stage сборки, backend/nginx работают не от root, healthchecks, `restart`. В Docker используется отдельный контейнер PostgreSQL и `DATABASE_URL` (встроенный embedded-postgres не запускается). Прежний режим `npm start` / `npm run dev:*` не изменён.

## Локальный запуск
```bash
cp .env.example .env        # задайте POSTGRES_PASSWORD, JWT_SECRET, ADMIN_PASSWORD
docker compose config
docker compose up -d --build
docker compose ps           # все сервисы healthy
```
Откройте http://localhost:8080. При первом старте backend применяет миграции, импортирует `content/` (если БД пуста) и создаёт администратора (`ADMIN_EMAIL` / `ADMIN_PASSWORD`).
Проверка: `curl localhost:8080/api/health`; регистрация → вход → 2FA в профиле; `docker compose restart backend` и `docker compose down` + `up -d` — данные сохраняются (том `pgdata`).
> ⚠ **Не выполняйте `docker compose down -v`** без резервной копии — флаг `-v` удаляет том с данными.
Почта обязательна: `SMTP_USER` и `SMTP_PASSWORD` (Gmail, пароль приложения) нужно заполнить в `.env`, иначе `docker compose up` остановится с ошибкой, а регистрация и восстановление пароля были бы закрыты. Ключи Gemini и Anthropic не нужны.

## Production-надстройка
```bash
# в .env: COOKIE_SECURE=true (если HTTPS), APP_URL=https://ваш-домен. Порт сайта слушает только 127.0.0.1:8080, наружу его выставляет HTTPS-прокси (Caddy), см. AWS_DEPLOYMENT.md
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```
Добавляет обязательные секреты, read-only ФС, `cap_drop: ALL`, лимиты памяти, ротацию логов. HTTPS терминируйте перед nginx (Caddy/certbot/балансировщик). Если открывать сайт по `http://` при `COOKIE_SECURE=true`, браузер не сохранит сессию.

## IaaS (Ubuntu / AWS EC2) — подготовка, не выполнялось
1. VM Ubuntu 22.04/24.04; Security Group: 22 (ваш IP), 80, 443; порт БД не открывать.
2. `curl -fsSL https://get.docker.com | sh && sudo usermod -aG docker $USER`
3. `git clone <repo> /opt/huda && cd /opt/huda && cp .env.example .env` → заполнить.
4. `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`
5. Домен → публичный IP; HTTPS (Caddy `reverse_proxy 127.0.0.1:80`); затем `COOKIE_SECURE=true`.
Скрипт первичной настройки ВМ: `deploy/ec2-user-data.sh` (не запускался).
**Развёртывание на VM не выполнено — PENDING: нужен ваш облачный аккаунт (AWS/Azure/GCP) и доступ.**

## Запуск HUDA на Windows для новичка (по шагам)
1. **WSL 2** (один раз). Пуск → введите `PowerShell` → правой кнопкой «Запуск от имени администратора» → `wsl --install` → перезагрузите компьютер. Если вывод `wsl --status` пишет, что WSL не установлен, Docker Desktop не запустится.
2. **Docker Desktop**: запустите из меню Пуск, примите условия, дождитесь зелёного значка «Engine running» (1-3 минуты).
3. **Папка проекта**: откройте PowerShell (обычный) и перейдите: `cd C:\Users\user\Desktop\hudu`.
4. **Файл .env**: `copy .env.example .env`, откройте `.env` в Блокноте и заполните:
   - `POSTGRES_PASSWORD` — любой длинный пароль (придумайте сами);
   - `JWT_SECRET` — выполните `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` и вставьте результат;
   - `ADMIN_PASSWORD` — пароль первого администратора (придумайте сами, минимум 8 символов, буква и цифра);
   - `SMTP_USER` — ваш Gmail-адрес; `SMTP_PASSWORD` — **пароль приложения** Google из 16 символов (не пароль от Gmail): myaccount.google.com → Безопасность → включить двухэтапную аутентификацию → «Пароли приложений» → создать.
   Не отправляйте `.env` никому и не загружайте на GitHub (он в `.gitignore`).
5. **Запуск**: `docker compose up -d --build` (первая сборка 3-10 минут), затем `docker compose ps` — у `db`, `backend`, `proxy` должно быть `healthy`.
6. **Открыть сайт**: http://localhost:8080 — зарегистрируйтесь, придёт письмо, перейдите по ссылке и войдите.
7. **Если что-то не так**: `docker compose logs backend --tail 50` (причина ошибки). **Остановить**: `docker compose down` (данные сохраняются). Никогда не `down -v`: это удалит базу.

## Установка Docker Desktop на Windows 11
1. PowerShell от имени администратора: `wsl --install`, затем перезагрузить компьютер.
2. `winget install -e --id Docker.DockerDesktop` (или установщик с https://www.docker.com/products/docker-desktop/).
3. Запустить Docker Desktop, принять условия, дождаться статуса «Engine running».
4. Проверка: `docker version` и `docker compose version`.
5. В папке проекта: `copy .env.example .env`, заполнить обязательные поля, `docker compose up -d --build --wait`, открыть http://localhost:8080.

Сборку и запуск также проверяет GitHub Actions (`.github/workflows/docker.yml`) при каждой отправке ветки.
