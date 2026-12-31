#!/usr/bin/env bash
# يبني تطبيقي رِنّ لأندرويد (غلاف WebView للموقع) دون Gradle: نسخة «المحل» ونسخة «الإدارة».
# يحتاج: JDK 17+ وAndroid SDK فيه platforms;android-34 وbuild-tools;35.0.0 (ANDROID_HOME).
# BASE_URL عنوان الموقع. مفتاح التوقيع KEYSTORE يُنشأ أول مرة: احفظه خارج git، فتحديث تطبيق مثبّت يحتاج المفتاح نفسه.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:?ANDROID_HOME is required}"; BT="$SDK/build-tools/35.0.0"; JAR="$SDK/platforms/android-34/android.jar"
BASE_URL="${BASE_URL:-https://jahiz.jahiz-app.workers.dev}"
KEYSTORE="${KEYSTORE:-$HOME/.rinn-android/release.jks}"; KEYPASS="${KEYPASS:?KEYPASS is required}"
if [ ! -f "$KEYSTORE" ]; then
  mkdir -p "$(dirname "$KEYSTORE")"
  keytool -genkeypair -keystore "$KEYSTORE" -alias rinn -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KEYPASS" -keypass "$KEYPASS" -dname "CN=RINN, C=SA" 2>/dev/null
fi

build() { # name package label path
  local name=$1 pkg=$2 label=$3 path=$4 OUT=build/$1
  rm -rf "$OUT"; mkdir -p "$OUT/res/values" "$OUT/res/mipmap" "$OUT/classes" "$OUT/gen"
  cp res/mipmap/* "$OUT/res/mipmap/"
  sed "s|APP_NAME|$label|; s|START_URL|$BASE_URL$path|" res/values/strings.xml > "$OUT/res/values/strings.xml"
  "$BT/aapt2" compile --dir "$OUT/res" -o "$OUT/compiled.zip"
  "$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml --rename-manifest-package "$pkg" \
    -o "$OUT/base.apk" --java "$OUT/gen" --auto-add-overlay "$OUT/compiled.zip"
  javac -source 8 -target 8 -nowarn -encoding UTF-8 -classpath "$JAR" -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java') 2>&1 \
    | grep -v "bootstrap classpath\|source value 8\|target value 8\|To suppress warnings\|JAVA_TOOL_OPTIONS\|warning" || true
  "$BT/d8" --min-api 24 --lib "$JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class') 2>&1 | grep -v JAVA_TOOL_OPTIONS || true
  cp "$OUT/base.apk" "$OUT/unsigned.apk"; (cd "$OUT" && zip -q -j unsigned.apk classes.dex)
  "$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
  "$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KEYPASS" --ks-key-alias rinn --out "build/$name.apk" "$OUT/aligned.apk" 2>&1 | grep -v JAVA_TOOL_OPTIONS || true
  "$BT/apksigner" verify "build/$name.apk" 2>&1 | grep -v JAVA_TOOL_OPTIONS || true
  echo "APK: $(pwd)/build/$name.apk"
}
build rinn-shop me.alaoufi.rinn.shop 'رِنّ المحل' /shop
build rinn-admin me.alaoufi.rinn.admin 'رِنّ الإدارة' /admin
