# Развёртывание HUDA на AWS EC2: план на следующий сеанс

Ресурсы ещё не создавались. Общая архитектура описана в `AWS_DEPLOYMENT.md`; здесь порядок действий.

## Шаг 0. Аккаунт AWS (делаете вы)
1. https://console.aws.amazon.com/ec2 → «Complete your AWS registration»: карта, телефон, тариф поддержки **Basic** (бесплатный).
2. «Upgrade plan» не нажимать без решения о платном плане.
3. Активация может занять до 24 часов.
4. Billing → Credits: записать остаток и срок действия.
5. Billing → Budgets: создать бюджет с уведомлением на email.

## Шаг 1. Оценка стоимости (до создания чего-либо)
Ориентир, не из вашего аккаунта: `t3.small` + 20 ГБ gp3 + публичный IPv4 — около 23 $ в месяц при работе 24/7.
Проверить в AWS Pricing Calculator и убедиться, что выбранный тип доступен на вашем плане. Создавать только после вашего «да».

## Шаг 2. Правки кода перед деплоем (сделаны на ветке feature, в `main` пока не перенесены)
- `docker/nginx/proxy.conf`: реальный IP посетителя из `X-Forwarded-For` (только от частных сетей хоста). Без этого за Caddy лимиты запросов были бы общими для всех.
- `docker-compose.yml`: `SMTP_USER` и `SMTP_PASSWORD` обязательны, без них `docker compose up` остановится с понятной ошибкой. Backend в production тоже не стартует без почты.
- Если Gmail отклонил письмо, регистрация возвращает 503 и аккаунт не создаётся (раньше оставался неподтверждаемый аккаунт). При старте в логе видно, принял ли Gmail вход: `docker compose logs backend | grep "\[mail\]"`.
- Проверяется в GitHub Actions: регистрация с письмом, вход, сброс пароля и лимиты по реальному IP. В Шаге 4 клонировать ветку, где есть эти правки (сейчас `feature/university-requirements-minimal`, после переноса в `main` - `main`).

## Шаг 3. Сервер
- Ubuntu 24.04, `t3.small`, 20 ГБ gp3, регион `eu-central-1`.
- Входящие порты: 22 только с вашего IP; 80 и 443 для всех. Порты 3000, 5432, 8080 не открывать.
- Elastic IP. SSH-ключ `huda.pem` хранить у себя, в GitHub не класть.

```powershell
ssh -i $HOME\.ssh\huda.pem ubuntu@ПУБЛИЧНЫЙ_IP
```

## Шаг 4. Приложение (на сервере)
```bash
curl -fsSL https://get.docker.com | sudo sh
git clone --branch ВЕТКА_С_ПРАВКАМИ_ШАГА_2 https://github.com/aiiturgan/ISLAM.git huda && cd huda
cp .env.example .env && chmod 600 .env
nano .env
```
Заполнить на сервере (значения никуда не копировать и не присылать в чат):

| Переменная | Что указать |
|---|---|
| `POSTGRES_PASSWORD` | длинный случайный пароль из букв и цифр (`openssl rand -hex 24`) |
| `JWT_SECRET` | `openssl rand -hex 48` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | первый администратор |
| `SMTP_USER`, `SMTP_PASSWORD` (обязательны) | Gmail и пароль приложения (из Vercel прочитать нельзя; если не сохранён, создать новый, старый не удалять) |
| `APP_URL` | `https://ИМЯ-САЙТА` |
| `COOKIE_SECURE` | `true` |
| `HTTP_PORT` | `127.0.0.1:8080` |

```bash
sudo docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
sudo docker compose ps
```

## Шаг 5. HTTPS без изменения DNS
Имя сайта: `IP-через-дефисы.sslip.io` (например, `3-70-1-2.sslip.io`). Его же указать в `APP_URL`.
```bash
sudo apt update && sudo apt install -y caddy
printf 'ИМЯ-САЙТА {\n  reverse_proxy 127.0.0.1:8080\n}\n' | sudo tee /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl https://ИМЯ-САЙТА/api/health
```

## Шаг 6. Проверки
- Регистрация, письмо, вход, выход, «Забыли пароль», 2FA.
- `sudo reboot` → контейнеры поднялись сами, данные на месте.
- `bash deploy/backup.sh`, затем настроить cron и хранить копию вне сервера.

## Данные
На AWS будет **новая пустая база** с тем же контентом уроков. Боевые пользователи остаются в Neon и на Vercel. Перенос данных — отдельное решение: понадобятся резервная копия, план и тот же ключ шифрования 2FA.

## Чтобы не было лишних расходов
Остановленный инстанс не тарифицирует вычисления, но диск и IPv4 тарифицируются. После защиты проекта удалить инстанс, диск и Elastic IP (после резервной копии и с вашего согласия).


## Ключи Gemini и Anthropic
Не нужны. `GEMINI_API_KEY` и `ANTHROPIC_API_KEY` оставьте пустыми: регистрация, вход, обучение, намаз, восстановление пароля и 2FA работают без них, отключается только раздел «Ассистент».
