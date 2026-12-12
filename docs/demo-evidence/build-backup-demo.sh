#!/usr/bin/env bash
# Build the silent backup slideshow from the 2026-12-12 screenshots.
#
# This is a static fallback, not a recording of a rehearsal. It never adds
# narration and it says so on screen. See docs/demo-video.md.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SRC="$ROOT/docs/demo-evidence/2026-12-12"
OUT="$ROOT/docs/demo-evidence/backup-demo.mp4"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

FONT="$(fc-match 'DejaVu Sans' -f '%{file}' 2>/dev/null || true)"
FONT_BOLD="$(fc-match 'DejaVu Sans:bold' -f '%{file}' 2>/dev/null || true)"
if [ ! -f "$FONT" ] || [ ! -f "$FONT_BOLD" ]; then
  echo "DejaVu Sans / DejaVu Sans Bold not found; set FONT and FONT_BOLD" >&2
  exit 1
fi

W=1920
H=1080
FPS=30
DUR=2.5
FADE=0.3

# file|headline|subline — keep the order of the numbered screenshot set.
SCENES=(
  "00-home-signed-out.jpg|1/10 · Acasă, nesemnat|/members — banner demo, card de adunare"
  "01-home-signed-in.jpg|2/10 · Intrat ca „Ana Demo”|/members — sesiune de membru demonstrativ"
  "02-assembly.jpg|3/10 · Adunarea generală|/members/assemblies/upfr-aga-2026 — agendă demonstrativă"
  "03-citation.jpg|4/10 · Punctul 1: citat și pagină|rezumat verificat · intenție privată · numărătoare anonimă"
  "04-proposals.jpg|5/10 · Propuneri|/members/proposals — o propunere deschisă"
  "05-proposal-detail.jpg|6/10 · Detaliu propunere|/members/proposals/youtube-monitoring — surse și prag"
  "06-earnings.jpg|7/10 · Câștiguri (ilustrative)|/members/earnings — estimare, nu sumă confirmată"
  "07-admin-overview.jpg|8/10 · Admin|/admin — operator local de dezvoltare"
  "08-admin-review.jpg|9/10 · Verificare umană|/admin/review — starea „Rezumat verificat”"
  "09-privacy.jpg|10/10 · Confidențialitate|/members/privacy — ce stocăm și ce nu facem"
)

# 1. Title card: 2.4 s, states that this is not a rehearsal recording.
printf '%s' "Quorum — demo de rezervă" >"$TMP/title.txt"
printf '%s' "Capturi reale din 12 decembrie 2026 · fără narator" >"$TMP/subtitle.txt"
printf '%s' "Slideshow static. Nu este o înregistrare a repetiției." >"$TMP/footnote.txt"

ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "color=c=0x101014:s=${W}x${H}:r=${FPS}:d=2.4" \
  -vf "drawtext=fontfile='$FONT_BOLD':textfile='$TMP/title.txt':fontcolor=white:fontsize=78:x=(w-text_w)/2:y=h/2-150,drawtext=fontfile='$FONT':textfile='$TMP/subtitle.txt':fontcolor=white@0.86:fontsize=38:x=(w-text_w)/2:y=h/2-10,drawtext=fontfile='$FONT':textfile='$TMP/footnote.txt':fontcolor=0xf0c674:fontsize=28:x=(w-text_w)/2:y=h/2+90,fade=t=in:st=0:d=${FADE},fade=t=out:st=2.1:d=${FADE},format=yuv420p" \
  -an -c:v libx264 -preset medium -crf 20 -profile:v high -level 4.0 -g 60 -r "$FPS" \
  "$TMP/scene-00.mp4"

# 2. One clip per screenshot, with a permanent "backup screen" badge and a caption.
i=0
for scene in "${SCENES[@]}"; do
  i=$((i + 1))
  IFS='|' read -r img head sub <<<"$scene"
  if [ ! -f "$SRC/$img" ]; then
    echo "missing screenshot: $SRC/$img" >&2
    exit 1
  fi
  printf '%s' "$head" >"$TMP/head.txt"
  printf '%s' "$sub" >"$TMP/sub.txt"

  ffmpeg -hide_banner -loglevel error -y \
    -loop 1 -framerate "$FPS" -t "$DUR" -i "$SRC/$img" \
    -vf "scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x0b0b0c,drawbox=x=0:y=0:w=iw:h=56:color=black@0.84:t=fill,drawtext=fontfile='$FONT_BOLD':text='ECRAN DE REZERVĂ · FĂRĂ NARATOR':fontcolor=white:fontsize=24:x=48:y=15,drawbox=x=0:y=ih-172:w=iw:h=172:color=black@0.88:t=fill,drawbox=x=0:y=ih-172:w=iw:h=4:color=0xf0c674:t=fill,drawtext=fontfile='$FONT_BOLD':textfile='$TMP/head.txt':fontcolor=white:fontsize=44:x=60:y=h-136,drawtext=fontfile='$FONT':textfile='$TMP/sub.txt':fontcolor=white@0.86:fontsize=28:x=62:y=h-76,fade=t=in:st=0:d=${FADE},fade=t=out:st=2.2:d=${FADE},format=yuv420p" \
    -an -c:v libx264 -preset medium -crf 20 -profile:v high -level 4.0 -g 60 -r "$FPS" \
    "$TMP/scene-$(printf '%02d' "$i").mp4"
done

# 3. Concatenate in scene order and put the moov atom first for instant playback.
: >"$TMP/list.txt"
for clip in "$TMP"/scene-*.mp4; do
  printf "file '%s'\n" "$clip" >>"$TMP/list.txt"
done

ffmpeg -hide_banner -loglevel error -y \
  -f concat -safe 0 -i "$TMP/list.txt" \
  -c copy -movflags +faststart \
  -metadata title="Quorum backup demo (slideshow, silent)" \
  -metadata comment="Static fallback built from docs/demo-evidence/2026-12-12 screenshots. No rehearsal recording, no narration." \
  "$OUT"

echo "wrote $OUT"
ffprobe -v error -select_streams v:0 \
  -show_entries stream=codec_name,width,height,pix_fmt,r_frame_rate \
  -show_entries format=duration,size -of default=noprint_wrappers=1 "$OUT"
sha256sum "$OUT"
