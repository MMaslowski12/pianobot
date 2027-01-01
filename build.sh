#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
target="${1:-$HOME/Applications/Piano.app}"
target="${target:A}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
mkdir -p .build
if [[ ! -f samples/C4v8.mp3 && ! -f .build/Piano-master/audio/C4v8.mp3 ]]; then
  curl -fLsS 'https://codeload.github.com/tambien/Piano/tar.gz/refs/heads/master' -o .build/piano.tar.gz
  echo '3222d5276a0fb3c8452a78d457456a9b99a5ea5ba57618028b55a98bd929358a  .build/piano.tar.gz' | shasum -a 256 --check
  tar -xzf .build/piano.tar.gz -C .build Piano-master/README.md Piano-master/LICENSE.md 'Piano-master/audio/*v*.mp3'
fi
[[ -e samples ]] || ln -s .build/Piano-master/audio samples
for f in host/*.mjs ui/*.js; do node --check "$f"; done
if [[ ! -x .build/Piano || -n "$(find native -name '*.swift' -newer .build/Piano -print -quit)" ]]; then
  ./compile.sh
fi
app="$(mktemp -d)/Piano.app"
res="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$res/test"
cp .build/Piano "$app/Contents/MacOS/Piano"
cp native/Info.plist "$app/Contents/Info.plist"
cp -R host ui native build.sh compile.sh LICENSE "$res/"
cp test/lesson.test.mjs "$res/test/"
cp -RH samples "$res/"
[[ ! -f NOTICE.md ]] || cp NOTICE.md "$res/"
codesign --force --sign - --identifier local.pianobot.Piano "$app"
codesign --verify --strict "$app"
mkdir -p "${target:h}"
if [[ -e "$target" ]]; then mv "$target" "${2:-.build/Prior-$$.app}"; fi
mv "$app" "$target"
echo "$target"
