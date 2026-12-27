# Shared by the two Bash installers. Keep game data separate from the program.
[[ $HOME == /* && $HOME != / && $HOME != *$'\n'* ]] || { echo 'Expected an absolute home directory.' >&2; exit 1; }
id=io.skyvale.Skyvale
data=${XDG_DATA_HOME:-}
[[ $data == /* ]] || data=$HOME/.local/share
app=$HOME/.local/opt/skyvale
bin=$HOME/.local/bin/skyvale
launcher=$data/applications/$id.desktop

# Do not overwrite or unlink an unrelated command, launcher, or icon.
declare -A links=(["$bin"]="$app/skyvale" ["$launcher"]="$app/share/applications/$id.desktop")
for size in 16 32 48 64 128 256 512; do
  icon=icons/hicolor/${size}x${size}/apps/$id.png
  links["$data/$icon"]="$app/share/$icon"
done

managed() {
  [[ ! -L $app && -f $app/.skyvale-install && $(<"$app/.skyvale-install") == "$id" ]]
}

refresh_desktop() {
  if command -v update-desktop-database >/dev/null && [[ -d $data/applications ]]; then
    update-desktop-database -q "$data/applications" || true
  fi
  if command -v gtk-update-icon-cache >/dev/null && [[ -d $data/icons/hicolor ]]; then
    gtk-update-icon-cache -q -t "$data/icons/hicolor" || true
  fi
}
