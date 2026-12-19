#!/usr/bin/env bash
# Demostracion controlada del bloqueo intencional del security gate.
#
#   ./scripts/demo-security-gate.sh add      inyecta una cadena de prueba
#   ./scripts/demo-security-gate.sh remove   la retira
#
# SOBRE LA CADENA USADA
# ---------------------
# NO se usan credenciales reales, tokens validos ni secretos de Azure.
# La cadena se GENERA al azar en el momento, con la forma sintactica de un AWS
# Access Key ID (AKIA + 16 caracteres). Es un identificador que nunca fue
# emitido, no lleva secret key asociada y no da acceso a nada.
#
# Por que no se usa la clave de ejemplo de la documentacion de AWS
# (AKIAIOSFODNN7EXAMPLE): Gitleaks la tiene en su allowlist por defecto, de modo
# que el escaneo saldria limpio y la demostracion daria una falsa confianza.
# Verificado contra gitleaks v8.21.2.
#
# El valor se genera en ejecucion para que este propio script no contenga
# ningun literal que dispare el detector en cada corrida de CI.
set -euo pipefail

TARGET="demo/fake-credentials.txt"

case "${1:-}" in
  add)
    # od sobre una lectura de tamano fijo: evita el SIGPIPE que provocaria
    # `tr < /dev/urandom | head` bajo `set -o pipefail`.
    body="$(od -An -tx1 -N 8 /dev/urandom | tr -d ' \n' | tr '[:lower:]' '[:upper:]' | cut -c1-16)"
    mkdir -p "$(dirname "$TARGET")"
    cat > "$TARGET" <<INNER
# ============================================================================
# ARCHIVO DE DEMOSTRACION - NO ES UNA CREDENCIAL REAL
# Valor generado al azar por scripts/demo-security-gate.sh.
# Existe unicamente para demostrar que el security gate bloquea el merge.
# Eliminalo con: ./scripts/demo-security-gate.sh remove
# ============================================================================
aws_access_key_id = AKIA${body}
INNER
    echo "Creado $TARGET con una cadena de prueba generada al azar."
    echo "Siguiente paso:"
    echo "  git add -A && git commit -m 'demo: secreto ficticio' && git push"
    echo "  gh pr create --fill --base main"
    ;;
  remove)
    rm -f "$TARGET"
    rmdir demo 2>/dev/null || true
    echo "Eliminado $TARGET. Vuelve a empujar el PR para demostrar el run en verde."
    ;;
  *)
    echo "Uso: $0 {add|remove}" >&2
    exit 2
    ;;
esac
