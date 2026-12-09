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
  elif case "$target" in *personal-context.json) true ;; *) false ;; esac; then
    if grep -Fq "moro por aqui mesmo, na região central" "$target" \
      && grep -Fq '"tenho 28"' "$target" \
      && grep -Fq "trabalho com tecnologia e projetos digitais" "$target" \
      && grep -Fq "curto treinar, sair pra comer algo bom e viajar quando dá" "$target" \
      && grep -Fq "tenho sim, @seu_usuario, me chama lá" "$target" \
      && [ "$(grep -Fc '"question":' "$target")" -eq 6 ]; then
      cp "$example" "$target"
      echo "[setup] migrated unedited v1.4.0 PT template $target"
    elif grep -Fq "i live right here in town, near downtown" "$target" \
      && grep -Fq '"i'\''m 28"' "$target" \
      && grep -Fq "i work in tech and product" "$target" \
      && grep -Fq "working out, trying good food spots, and weekend trips" "$target" \
      && grep -Fq "yeah, @your_handle, shoot me a message there" "$target" \
      && [ "$(grep -Fc '"question":' "$target")" -eq 6 ]; then
      cp "$example" "$target"
      echo "[setup] migrated unedited v1.4.0 EN template $target"
    fi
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
elif grep -Eq 'config/ai/\{idioma\}' ".env" && grep -Eq '^AI_LANGUAGE=espanol([[:space:]]|$)' ".env"; then
  (
    umask 077
    awk '
      /config\/ai\/\{idioma\}/ {
        print "# Idioma dos prompts de chat/openers/análise: auto (segue UI_LANGUAGE) | portugues | espanol | english"
        saw_legacy_comment = 1
        next
      }
      saw_legacy_comment && /^AI_LANGUAGE=espanol([[:space:]]|$)/ {
        print "AI_LANGUAGE=auto"
        saw_legacy_comment = 0
        next
      }
      {
        saw_legacy_comment = 0
        print
      }
    ' ".env" > ".env.tmp"
  ) && mv ".env.tmp" ".env" || {
    rm -f ".env.tmp"
    exit 1
  }
  echo "[setup] migrated legacy AI_LANGUAGE=espanol to AI_LANGUAGE=auto in .env"
fi
chmod 600 ".env"
