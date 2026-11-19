#!/usr/bin/env bash
# ALTERNATIF: tek dosyalik FKT-Siparis-Takip.exe (Node SEA). paketle.sh sonrasinda calistirin.
# Not: node.exe'ye veri gomuldugu icin resmi imza gecersiz olur -> Defender/SmartScreen uyarabilir.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$HERE/../dist"; SRC="$DIST/FKT-Siparis-Takip/program"
NODE_VER="$(node -v)"   # blob, onu ureten Node surumuyle ayni surum exe'ye gomulmeli
CACHE="$DIST/.node-$NODE_VER"; mkdir -p "$CACHE"
if [ ! -f "$CACHE/node.exe" ]; then
  curl -sSf -o "$CACHE/node.exe" "https://nodejs.org/dist/$NODE_VER/win-x64/node.exe"
  curl -sSf -o "$CACHE/SHASUMS256.txt" "https://nodejs.org/dist/$NODE_VER/SHASUMS256.txt"
fi
( cd "$CACHE" && grep " win-x64/node.exe\$" SHASUMS256.txt | sed 's# win-x64/node.exe# node.exe#' | sha256sum -c - )
W="$DIST/.sea"; rm -rf "$W"; mkdir -p "$W"
( cd "$SRC" && tar --format=ustar -czf "$W/app.tgz" app )
node -p "require('$HERE/app/package.json').version + '-' + Date.now()" > "$W/version.txt"
cp "$HERE/tools/sea-main.js" "$W/"
cat > "$W/sea-config.json" <<EOF
{ "main": "sea-main.js", "output": "sea-prep.blob", "disableExperimentalSEAWarning": true, "useCodeCache": false,
  "assets": { "app.tgz": "app.tgz", "version.txt": "version.txt" } }
EOF
( cd "$W" && node --experimental-sea-config sea-config.json )
cp "$CACHE/node.exe" "$W/FKT-Siparis-Takip.exe"
( cd "$W" && npx --yes postject@1.0.0-alpha.6 FKT-Siparis-Takip.exe NODE_SEA_BLOB sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2 )
mkdir -p "$DIST/tek-exe"; cp "$W/FKT-Siparis-Takip.exe" "$DIST/tek-exe/"
sed 's/$/\r/' > "$DIST/tek-exe/OKUBENI.txt" <<'EOF'
FKT-Siparis-Takip.exe - TEK DOSYA ALTERNATİFİ
Önerilen kullanım BASLAT.bat'lı klasör sürümüdür (resmi imzalı node.exe).
Bu .exe imzasızdır; Windows Defender / SmartScreen uyarı verebilir veya engelleyebilir.
Çalıştırınca exe'nin yanına "yerel" klasörü açılır (yazılamıyorsa %LOCALAPPDATA%\FKT-Siparis-Takip).
Kullanım ve sorun giderme için klasör sürümündeki KULLANIM.txt geçerlidir.
EOF
( cd "$DIST" && rm -f FKT-Siparis-Takip-tek-exe.zip && zip -qr -9 FKT-Siparis-Takip-tek-exe.zip tek-exe )
ls -la "$DIST/tek-exe" "$DIST/FKT-Siparis-Takip-tek-exe.zip"
