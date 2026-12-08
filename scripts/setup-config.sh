#!/usr/bin/env sh
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

copy_if_missing() {
  example="$1"
  target="$2"

  if [ ! -f "$target" ]; then
    mkdir -p "$(dirname "$target")"
    cp "$example" "$target"
    echo "[setup] created $target from example"
  fi
}

copy_if_missing "config/ai/beauty-filter.example.json" "config/ai/beauty-filter.json"
copy_if_missing "config/ai/gender-filter.example.json" "config/ai/gender-filter.json"
copy_if_missing "config/ai/excluded-names.example.json" "config/ai/excluded-names.json"

for lang in portugues espanol english; do
  copy_if_missing "config/ai/${lang}/analysis.example.json" "config/ai/${lang}/analysis.json"
  copy_if_missing "config/ai/${lang}/chat.example.json" "config/ai/${lang}/chat.json"
  copy_if_missing "config/ai/${lang}/openers.example.json" "config/ai/${lang}/openers.json"
  copy_if_missing "config/ai/${lang}/personal-context.example.json" "config/ai/${lang}/personal-context.json"
done

copy_if_missing "context/instagrams.example.json" "context/instagrams.json"

if [ ! -f ".env" ]; then
  cp ".env.example" ".env"
  echo "[setup] created .env from .env.example"
fi
chmod 600 ".env"
