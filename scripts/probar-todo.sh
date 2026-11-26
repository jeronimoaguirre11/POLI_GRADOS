#!/usr/bin/env bash
# Corre las pruebas automaticas del gateway y de los 10 microservicios, sin
# Docker ni base de datos (las pruebas usan dobles de Prisma y servidores
# falsos). Lo usa Jenkins y sirve igual en Linux, macOS o Git Bash.
#
#   ./scripts/probar-todo.sh                 # todo
#   ./scripts/probar-todo.sh gateway         # solo algunos
#   ./scripts/probar-todo.sh services/auth-service
#
# En Windows (PowerShell) usa scripts/probar-todo.ps1.
set -uo pipefail

raiz="$(cd "$(dirname "$0")/.." && pwd)"
cd "$raiz"

if [ "$#" -gt 0 ]; then
  carpetas=("$@")
else
  carpetas=(gateway services/*-service)
fi

fallidos=()
for carpeta in "${carpetas[@]}"; do
  echo ""
  echo "==================== $carpeta ===================="
  (
    cd "$carpeta" || exit 1
    # npm ci instala exactamente lo del package-lock.json.
    [ -d node_modules ] || npm ci --no-audit --no-fund || exit 1
    # Los servicios con base de datos necesitan el cliente de Prisma
    # generado para compilar. No se conecta a ninguna base: la URL es falsa.
    if [ -d prisma ]; then
      DATABASE_URL="postgresql://x:x@localhost:5432/x" npx prisma generate >/dev/null || exit 1
    fi
    npm test
  ) || fallidos+=("$carpeta")
done

echo ""
if [ "${#fallidos[@]}" -gt 0 ]; then
  echo "FALLARON: ${fallidos[*]}"
  exit 1
fi
echo "Todas las pruebas pasaron (${#carpetas[@]} proyectos)."
