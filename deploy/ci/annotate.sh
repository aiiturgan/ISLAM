#!/usr/bin/env bash
# Выводит хвост файла как ошибку-аннотацию GitHub Actions (видна в публичном API запуска без входа в GitHub).
# Использование: bash deploy/ci/annotate.sh "Заголовок" файл [строк]
title="$1"; file="$2"; n="${3:-30}"
[ -f "$file" ] || exit 0
msg=$(tail -n "$n" "$file" | tr -d '\r' | sed 's/%/%25/g' | awk '{printf "%s%%0A", $0}' | cut -c1-3800)
echo "::error title=${title}::${msg}"
