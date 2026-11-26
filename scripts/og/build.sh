#!/bin/zsh
# 공유 썸네일(public/og.png, public/og-en.png)을 template.html에서 다시 만든다. macOS의 Google Chrome이 필요하다.
#   zsh scripts/og/build.sh
cd "$(dirname "$0")"
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
make() { # $1 언어 $2 제목 $3 부제 $4 한 줄 소개 $5 악기(쉼표로 구분)
  local lanes=$(print -r -- "$5" | sed -E 's#([^,]+)#<span class="lane"><i></i>\1</span>#g; s#,##g')
  sed -e "s|{{LANG}}|$1|" -e "s|{{TITLE}}|$2|" -e "s|{{ROOM}}|$3|" -e "s|{{TAG}}|$4|" -e "s|{{LANES}}|$lanes|" template.html > "/tmp/og-$1.html"
  local out=../../public/og.png; [[ $1 == en ]] && out=../../public/og-en.png
  "$C" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1200,630 \
    --virtual-time-budget=8000 --user-data-dir="/tmp/og-chrome" --screenshot="$PWD/$out" "file:///tmp/og-$1.html" 2>/dev/null
  rm -f "/tmp/og-$1.html"
}
make ko "소리와 만나" "인공와우(CI) 사용자를 위한 만나 합주실" "악기 소리를 하나씩 켜고 끄며, 나에게 잘 들리는 소리를 찾아요" "피아노,카혼,트럼펫,베이스"
make en "Sound Manna" "Manna Ensemble Room for cochlear implant users" "Turn instruments on and off to find what you hear best" "Piano,Cajón,Trumpet,Bass"
