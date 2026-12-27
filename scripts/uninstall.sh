#!/usr/bin/env bash
set -euo pipefail
here=$(cd -- "$(dirname -- "$0")" && pwd -P)
source "$here/linux-paths.sh"

if [[ -e $app || -L $app ]] && ! managed; then
  echo "Refusing to remove an unmanaged directory: $app" >&2
  exit 1
fi
for path in "${!links[@]}"; do
  if [[ -L $path && $(readlink -- "$path") == "${links[$path]}" ]]; then rm -- "$path"; fi
done
if managed; then rm -rf -- "$app"; fi
refresh_desktop
printf 'Skyvale uninstalled. Player saves and settings are preserved in %s/skyvale.\n' "$data"
