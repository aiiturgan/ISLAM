#!/usr/bin/env bash
# Сквозная проверка запущенного стека (nginx → backend → PostgreSQL) без AI-ключей:
# регистрация → письмо → подтверждение → вход → «забыли пароль» → новый пароль → вход; затем лимиты запросов по реальному IP.
# Почта читается из приёмника mailpit (docker-compose.ci.yml). Пароли здесь одноразовые, тестовые.
set -euo pipefail
BASE="${BASE:-http://localhost:8080}"; MAIL="${MAIL:-http://127.0.0.1:8025}"
EMAIL="ci$(date +%s)@example.com"; PW1="CiPassw0rdOne"; PW2="CiPassw0rdTwo"
JAR="$(mktemp)"; fail() { echo "FAIL: $*" >&2; exit 1; }
j() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const o=JSON.parse(s||'{}');const v=process.argv[1].split('.').reduce((a,k)=>a==null?a:a[k],o);console.log(v===undefined?'':v)})" "$1"; }
csrf() { curl -fsS -c "$JAR" -b "$JAR" "$BASE/api/csrf" >/dev/null; awk '$6=="huda_csrf"{print $7}' "$JAR"; }
post() { # путь, json, [доп. заголовок] -> "тело\nкод"
  local t; t="$(csrf)"
  curl -sS -c "$JAR" -b "$JAR" -H "content-type: application/json" -H "x-csrf-token: $t" ${3:+-H "$3"} -w '\n%{http_code}' -d "$2" "$BASE/api$1"
}
code() { tail -n1 <<<"$1"; }; body() { sed '$d' <<<"$1"; }
wait_mail() { # kind(verify-email|reset-password) -> token
  for _ in $(seq 1 30); do
    local ids; ids="$(curl -fsS "$MAIL/api/v1/messages" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{for(const m of JSON.parse(s).messages||[])if((m.To||[]).some(t=>t.Address==='$EMAIL'))console.log(m.ID)})")"
    for id in $ids; do
      local tok; tok="$(curl -fsS "$MAIL/api/v1/message/$id" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const t=JSON.parse(s).Text||'';const m=t.match(/$1\?token=([A-Za-z0-9_-]+)/);if(m)console.log(m[1])})")"
      [ -n "$tok" ] && { echo "$tok"; return; }
    done; sleep 1
  done; return 1
}

echo "1. регистрация"
r="$(post /auth/register "{\"email\":\"$EMAIL\",\"password\":\"$PW1\",\"display_name\":\"CI\"}")"
[ "$(code "$r")" = 201 ] || fail "регистрация: $(code "$r") $(body "$r")"
[ "$(body "$r" | j delivered)" = true ] || fail "письмо не доставлено: $(body "$r")"
echo "2. вход до подтверждения запрещён"
r="$(post /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PW1\"}")"; [ "$(code "$r")" = 403 ] || fail "вход без подтверждения: $(code "$r")"
echo "3. подтверждение по ссылке из письма"
tok="$(wait_mail verify-email)" || fail "письмо подтверждения не пришло"
r="$(post /auth/verify-email "{\"token\":\"$tok\"}")"; [ "$(code "$r")" = 200 ] || fail "подтверждение: $(code "$r") $(body "$r")"
echo "4. вход"
r="$(post /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PW1\"}")"; [ "$(code "$r")" = 200 ] || fail "вход: $(code "$r") $(body "$r")"
echo "5. без AI-ключей ассистент отключён, а всё остальное работает"
curl -fsS -b "$JAR" "$BASE/api/chat/status" | j configured | grep -qx false || fail "ассистент должен быть не настроен (AI-ключи не заданы)"
curl -fsS -b "$JAR" "$BASE/api/progress" >/dev/null || fail "прогресс недоступен после входа"
echo "6. восстановление пароля"
r="$(post /auth/forgot-password "{\"email\":\"$EMAIL\"}")"; [ "$(code "$r")" = 200 ] || fail "forgot: $(code "$r") $(body "$r")"
rt="$(wait_mail reset-password)" || fail "письмо сброса не пришло"
r="$(post /auth/reset-password "{\"token\":\"$rt\",\"password\":\"$PW2\",\"confirm\":\"$PW2\"}")"; [ "$(code "$r")" = 200 ] || fail "reset: $(code "$r") $(body "$r")"
r="$(post /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PW1\"}")"; [ "$(code "$r")" = 401 ] || fail "старый пароль должен не подходить: $(code "$r")"
r="$(post /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PW2\"}")"; [ "$(code "$r")" = 200 ] || fail "вход с новым паролем: $(code "$r")"

echo "7. лимиты nginx считаются по реальному IP (X-Forwarded-For от частной сети хоста)"
hits() { local n=0 c; for _ in $(seq 1 40); do c="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "X-Forwarded-For: $1" -H 'content-type: application/json' -d '{}' "$BASE/api/auth/login")"; [ "$c" = 429 ] && n=$((n+1)); done; echo "$n"; }
a="$(hits 198.51.100.7)"; [ "$a" -gt 0 ] || fail "посетитель A должен упереться в лимит (429), получил 0"
c="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'X-Forwarded-For: 198.51.100.8' -H 'content-type: application/json' -d '{}' "$BASE/api/auth/login")"
[ "$c" != 429 ] || fail "посетитель B (другой IP) не должен делить лимит с A: получил 429"
echo "OK: e2e пройден (429 у A: $a, B свободен: HTTP $c)"
