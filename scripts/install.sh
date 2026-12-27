#!/usr/bin/env bash
set -euo pipefail
here=$(cd -- "$(dirname -- "$0")" && pwd -P)
source "$here/linux-paths.sh"

source_dir=${1:-$here/../dist/linux-unpacked}
if [[ $# == 0 && -x $here/skyvale ]]; then source_dir=$here; fi
if [[ ! -x $source_dir/skyvale || ! -f $source_dir/resources/app.asar || ! -f $source_dir/share/applications/$id.desktop ]]; then
  echo 'Missing Skyvale portable build. Extract the portable archive or run npm run package:dir.' >&2
  exit 1
fi
if [[ -e $app || -L $app ]] && ! managed; then
  echo "Refusing to replace an unmanaged installation: $app" >&2
  exit 1
fi
for path in "${!links[@]}"; do
  if [[ -e $path || -L $path ]] && [[ ! -L $path || $(readlink -- "$path") != "${links[$path]}" ]]; then
    echo "Refusing to overwrite $path" >&2
    exit 1
  fi
done

mkdir -p -- "${app%/*}"
stage=$(mktemp -d "${app%/*}/.skyvale-XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
cp -a -- "$source_dir" "$stage/new"
printf '%s\n' "$id" > "$stage/new/.skyvale-install"
# Application menu launchers do not necessarily inherit ~/.local/bin on PATH.
# Escape both desktop-entry syntax and the Exec field's double-quoted argument.
exe=$(printf '%s' "$app/skyvale" | sed -e 's/\\/\\\\\\\\/g' -e 's/["`$]/\\\\&/g' -e 's/%/%%/g')
entry=$stage/new/share/applications/$id.desktop
while IFS= read -r line; do
  if [[ $line == Exec=* ]]; then printf 'Exec="%s"\n' "$exe"; else printf '%s\n' "$line"; fi
done < "$entry" > "$stage/launcher"
mv -- "$stage/launcher" "$entry"

if managed; then mv -T -- "$app" "$stage/old"; fi
if ! mv -T -- "$stage/new" "$app"; then
  if [[ -d $stage/old ]]; then mv -T -- "$stage/old" "$app"; fi
  exit 1
fi
for path in "${!links[@]}"; do
  mkdir -p -- "${path%/*}"
  if [[ ! -L $path ]]; then ln -sT -- "${links[$path]}" "$path"; fi
done
refresh_desktop
printf 'Installed Skyvale at %s/skyvale\nLauncher: %s\nUninstall: %s/uninstall.sh\n' "$app" "$launcher" "$app"
