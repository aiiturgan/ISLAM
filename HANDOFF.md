# HUDA: продолжение работы на другом компьютере

## Текущее состояние
- Репозиторий: https://github.com/aiiturgan/ISLAM (существующий, новый не нужен).
- Код в Production: `main`, коммит `56f4ee4`. Сайт: https://huda-islam.vercel.app
- Рабочая ветка: `feature/university-requirements-minimal` (тот же код плюс эти инструкции).
- Боевая база Neon: миграции 001–004 применены. Резервная ветка Neon: `backup-before-004` (не удалять).
- AWS: не развёрнут, план в `AWS_TOMORROW.md`.

## Что установить (Windows 11)
1. Git: `winget install -e --id Git.Git`
2. Node.js **24** с https://nodejs.org (проверено на 24.22.1).
3. Docker Desktop нужен только для локальной проверки Docker (см. `DOCKER_GUIDE.md`).

PostgreSQL ставить не нужно: для разработки он запускается сам из зависимостей проекта.

## Первый запуск (PowerShell)
Кладите проект в путь без кириллицы.
```powershell
cd $HOME
git clone https://github.com/aiiturgan/ISLAM.git huda
cd huda
git switch feature/university-requirements-minimal
npm --prefix server ci
npm --prefix client ci
npm --prefix server run setup
npm start
```
Сайт: http://localhost:3000. Пароль локального администратора появится в `server/.dev-admin.txt`.

- Если PowerShell пишет, что выполнение сценариев отключено, вместо `npm` пишите `npm.cmd`.
- Если не запускается встроенный PostgreSQL: `winget install -e --id Microsoft.VCRedist.2015+.x64`.

## Тесты
Окно 1:
```powershell
$env:MAIL_OUTBOX="1"; npm run dev:server
```
Окно 2:
```powershell
$env:DATABASE_URL="postgres://huda:huda_dev@127.0.0.1:54330/huda"
$env:TEST_DATABASE_URL=$env:DATABASE_URL
npm test
```
Ожидается 23 из 23. **Никогда не запускайте тесты с адресом боевой базы.**

## Переменные окружения (значения здесь не хранятся)
**Локально:** ничего не обязательно. Не создавайте `.env` с боевым `DATABASE_URL`: локальный сервер тогда будет писать в боевую базу и применять к ней миграции.

**Vercel Production (уже заданы):** `DATABASE_URL` и остальные переменные интеграции Neon (`PG*`, `POSTGRES_*`, `NEON_PROJECT_ID`), `JWT_SECRET`, `TRUST_PROXY`, `SMTP_USER`, `SMTP_PASSWORD`, `APP_URL`.

**Vercel Preview:** `SMTP_USER`, `SMTP_PASSWORD` и переменные Neon. Preview работает с отдельной базой `huda_preview`.

**Необязательные:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `TOTP_ENC_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ANTHROPIC_API_KEY`, `AI_MODEL`. Ключа AI в Vercel сейчас нет.

Не меняйте `JWT_SECRET` в Production: от него зависит расшифровка секретов 2FA.

## Vercel и Neon на новом компьютере
- Ничего заново создавать не нужно. Войдите в тот же аккаунт Vercel в браузере и откройте проект `huda-islam`.
- Neon: Vercel → `huda-islam` → Storage → `neon-cerise-flame` → Open in Neon.
- Деплой идёт из GitHub автоматически: push в feature-ветку создаёт Preview, **push в `main` сразу публикует Production**.
- Не нажимайте «Create Project», «Create Storage» и «Upgrade».

## Что ещё проверить на боевом сайте
- Письмо «Забыли пароль» доходит, ссылка ведёт на `huda-islam.vercel.app`.
- Вход и выход на компьютере и телефоне.
- Включение 2FA, вход по коду и по резервному коду.
- Регистрация нового адреса и подтверждение по письму.

## Что сказать Claude Code завтра
> Прочитай HANDOFF.md и AWS_TOMORROW.md. Это существующий проект HUDA, не создавай новый.
> Без моего разрешения не меняй main, Production, боевую базу и не создавай платные ресурсы AWS.
> Отвечай по-русски.
