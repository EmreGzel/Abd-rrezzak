#!/usr/bin/env bash
# Windows teslim paketi: dist/FKT-Siparis-Takip.zip
# Gerekli: node.exe (resmi Windows x64, SHA256 dogrulanir), npm, zip
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
NODE_VER="${NODE_VER:-v22.23.4}"
DIST="$HERE/../dist"
OUT="$DIST/FKT-Siparis-Takip"
CACHE="${NODE_CACHE:-$DIST/.node-$NODE_VER}"
rm -rf "$OUT"; mkdir -p "$OUT/program" "$CACHE"

# 1) Resmi node.exe (imzali) + SHA256 kontrolu
if [ ! -f "$CACHE/node.exe" ]; then
  curl -sSf -o "$CACHE/node.exe" "https://nodejs.org/dist/$NODE_VER/win-x64/node.exe"
  curl -sSf -o "$CACHE/SHASUMS256.txt" "https://nodejs.org/dist/$NODE_VER/SHASUMS256.txt"
fi
( cd "$CACHE" && grep " win-x64/node.exe\$" SHASUMS256.txt | sed 's# win-x64/node.exe# node.exe#' | sha256sum -c - )
cp "$CACHE/node.exe" "$OUT/program/node.exe"

# 2) Uygulama + yalnizca calisma bagimliliklari
mkdir -p "$OUT/program/app"
cp -r "$HERE/app/server.js" "$HERE/app/package.json" "$HERE/app/package-lock.json" "$HERE/app/lib" "$HERE/app/public" "$OUT/program/app/"
( cd "$OUT/program/app" && npm ci --omit=dev --omit=optional --no-audit --no-fund --ignore-scripts >/dev/null )
NM="$OUT/program/app/node_modules"
rm -rf "$NM/@napi-rs" "$NM/pdfjs-dist/build" "$NM/pdfjs-dist/web" "$NM/pdfjs-dist/types" "$NM/pdfjs-dist/image_decoders" \
       "$NM/pdfjs-dist/legacy/web" "$NM/pdfjs-dist/legacy/image_decoders" "$NM/@types"
find "$NM" -name "*.map" -delete
find "$NM" \( -name "*.md" -o -name "*.ts" -o -name "CHANGELOG*" \) -not -name "LICENSE*" -delete 2>/dev/null || true

# 3) Baslatici, kullanim notu, kilavuz, ornek veri
cp "$HERE/paket/BASLAT.bat" "$OUT/"
sed 's/$/\r/' "$HERE/paket/KULLANIM.txt" > "$OUT/KULLANIM.txt"
[ -f "$HERE/paket/Kullanim_Kilavuzu.pdf" ] && cp "$HERE/paket/Kullanim_Kilavuzu.pdf" "$OUT/"
[ -f "$HERE/paket/Kullanim_Kilavuzu.pptx" ] && cp "$HERE/paket/Kullanim_Kilavuzu.pptx" "$OUT/"
cp "$HERE/paket/KABUL-RAPORU.md" "$OUT/KABUL-RAPORU.txt"
mkdir -p "$OUT/ornek-veri (deneme icin)"
cp "$HERE/ornek-veri/"*.xlsx "$HERE/ornek-veri/"*.pdf "$OUT/ornek-veri (deneme icin)/"

# 4) Zip
( cd "$DIST" && rm -f FKT-Siparis-Takip.zip && zip -qr -9 FKT-Siparis-Takip.zip FKT-Siparis-Takip )
du -sh "$OUT" "$DIST/FKT-Siparis-Takip.zip"
