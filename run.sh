#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
action=${1:-}
environment=${2:-}
version=${3:-}
build=${4:-}

if (( $# > 4 )); then
    echo "Uso: bash run.sh [serve|android|ios|mobile] [development|production] [versione [build]]" >&2
    exit 1
fi

case "$action" in
    serve|android|ios|mobile) ;;
    *)
        PS3="Azione: "
        select action in serve android ios mobile exit; do
            case "$action" in
                serve|android|ios|mobile) break ;;
                exit) exit 0 ;;
            esac
        done
        [[ -n "$action" ]] || exit 1
        ;;
esac

case "$environment" in
    development|production) ;;
    *)
        PS3="Configurazione: "
        select environment in development production exit; do
            case "$environment" in
                development|production) break ;;
                exit) exit 0 ;;
            esac
        done
        [[ -n "$environment" ]] || exit 1
        ;;
esac

if [[ "$action" == serve ]]; then
    if (( $# > 2 )); then
        echo "Per avviare il server specifica solo azione e configurazione." >&2
        exit 1
    fi
    exec npm run start -- --port 8112 --configuration="$environment"
fi

if (( $# > 3 )); then
    npm run release:prepare -- "$version" "$build"
elif (( $# > 2 )); then
    npm run release:prepare -- "$version"
fi

npm run build -- --configuration="$environment"

case "$action" in
    android|ios) platforms=("$action") ;;
    mobile) platforms=(android ios) ;;
esac

for platform in "${platforms[@]}"; do
    npx cap sync "$platform"
done
for platform in "${platforms[@]}"; do
    npx cap open "$platform"
done
