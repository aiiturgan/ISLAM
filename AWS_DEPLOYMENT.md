# HUDA на AWS EC2 — план (НЕ выполнялось, ресурсы не создавались)

## Архитектура
Интернет → EC2 (Ubuntu 24.04) → Caddy (HTTPS, 443) → nginx proxy из compose (8080) → frontend / backend → PostgreSQL (контейнер, том на EBS).

База: для проекта по умолчанию контейнер PostgreSQL на самой ВМ. Боевые данные Neon не переносятся и не удаляются. Переход на Neon с EC2 возможен, но требует отдельной правки compose и вашего решения.

## Инстанс
- Тип `t3.small` (2 ГБ). На `t3.micro` (1 ГБ) сборке образов может не хватить памяти.
- Диск 20 ГБ gp3, регион ближе к пользователям (например, eu-central-1).

## Security group (входящие)
| Порт | Откуда | Зачем |
|---|---|---|
| 22 | только ваш IP | SSH |
| 80 | 0.0.0.0/0 | получение сертификата, редирект |
| 443 | 0.0.0.0/0 | сайт |

Порты 8080, 3000 и 5432 наружу не открывать.

## SSH
Ключ создаётся в консоли EC2 (`huda.pem`), в репозиторий не кладётся. Подключение: `ssh -i huda.pem ubuntu@ПУБЛИЧНЫЙ_IP`. Вход по паролю не включать.

## Развёртывание (после вашего согласия)
Инструкция описывает состояние **после слияния** ветки `feature/university-requirements-minimal` в `main` (слияние делает владелец проекта): в `main` тогда есть обязательный SMTP, откат аккаунта при сбое письма, реальный IP в nginx и порт только на `127.0.0.1`. Пока слияния нет, клонируйте ветку `feature/university-requirements-minimal` вместо `main`.
```bash
curl -fsSL https://get.docker.com | sudo sh
git clone --branch main https://github.com/aiiturgan/ISLAM.git huda && cd huda
cp .env.example .env     # заполнить на сервере: POSTGRES_PASSWORD, JWT_SECRET, ADMIN_PASSWORD, SMTP_USER, SMTP_PASSWORD (без почты compose не запустится), APP_URL
# в .env: COOKIE_SECURE=true, APP_URL=https://ваш-домен. HTTP_PORT не менять: порт 8080 слушает только 127.0.0.1, наружу его выставляет Caddy
sudo docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
```

## HTTPS
Нужен домен (или бесплатный поддомен), указывающий на Elastic IP. Изменение DNS — только с вашего согласия.
```bash
sudo apt install -y caddy
printf 'ваш-домен {\n  reverse_proxy 127.0.0.1:8080\n}\n' | sudo tee /etc/caddy/Caddyfile
sudo systemctl reload caddy
```
Реальный IP посетителя nginx берёт из `X-Forwarded-For`, который Caddy выставляет сам; доверяется он только соединениям из частных сетей хоста (`docker/nginx/proxy.conf`). Поэтому порт nginx нельзя открывать в интернет напрямую: production-надстройка публикует его только на `127.0.0.1`.

## Резервные копии
`bash deploy/backup.sh`, по расписанию cron; копии хранить не только на самой ВМ.

## Примерная стоимость (проверьте в AWS Pricing Calculator)
| Ресурс | В месяц |
|---|---|
| t3.small, 24/7 | около 17 $ |
| 20 ГБ gp3 | около 2 $ |
| Публичный IPv4 | около 4 $ |
| **Итого** | **около 23 $** |

Оценка по памяти о ценах, не из вашего аккаунта. Промо-кредиты обычно покрывают эти услуги, но срок и условия смотрите в Billing → Credits. Остановленный инстанс не тарифицируется за вычисления, диск и Elastic IP — тарифицируются.
