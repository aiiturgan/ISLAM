#!/usr/bin/env bash
# IaaS (AWS EC2, Ubuntu 22.04/24.04): первичная настройка ВМ. НЕ выполнялось — сервер не создан.
# Запуск: как «User data» при создании инстанса или вручную от root. Секреты сюда не вписывать: .env создаётся на сервере.
set -euo pipefail
REPO="${REPO:-https://github.com/aiiturgan/ISLAM.git}"; BRANCH="${BRANCH:-main}"   # до слияния feature-ветки в main: BRANCH=feature/university-requirements-minimal
curl -fsSL https://get.docker.com | sh
git clone --branch "$BRANCH" "$REPO" /opt/huda
cd /opt/huda && cp .env.example .env
echo "Заполните /opt/huda/.env (POSTGRES_PASSWORD, JWT_SECRET, ADMIN_PASSWORD, SMTP_*, APP_URL, GEMINI_API_KEY), затем:"
echo "  cd /opt/huda && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build"
