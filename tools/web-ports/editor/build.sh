#!/usr/bin/env bash
# Compiles the 3D editor (Ray_Tracer) to WebAssembly, into games/editor.
# Needs Emscripten 4.0.4 in the PATH, python, and:
#   SRC  clone of github.com/NourBelghazi/Ray_Tracer
#   DEP  directory with:
#          of/            openFrameworks 0.12.1, with openFrameworksLibs_latest_emscripten_32
#                         (github.com/openframeworks/apothecary) extracted in of/libs
#          NotoSans.ttf   interface font (Segoe UI may not be redistributed), and its OFL.txt
# No threads: they need HTTP headers that GitHub Pages cannot send.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"
OUT="$HERE/../../../games/editor"
BUILD="${BUILD:-$SRC/build-web}"
OF="$DEP/of"
mkdir -p "$BUILD/obj" "$OUT"
python "$HERE/patch.py" "$SRC" "$OF" "$BUILD"
cp "$DEP/NotoSans.ttf" "$BUILD/data/interface.ttf"

{
    printf '%s\n' -std=c++20 -O3 -fexceptions -DURI_STATIC_BUILD -DTARGET_EMSCRIPTEN -Wno-everything \
        "-I$HERE/shims" "-I$HERE" "-I$BUILD/src"
    find "$OF/libs/openFrameworks" -type d | sed 's/^/-I/'
    ls -d "$OF"/libs/*/include | sed 's/^/-I/'
    printf '%s\n' "-I$OF/libs/freetype/include/freetype2" \
        "-I$OF"/addons/{ofxEmscripten,ofxGui,ofxAssimpModelLoader}/src
} > "$BUILD/flags.rsp"

PATCHED="$(cd "$BUILD/of" && ls ./*.cpp | sed 's/.*\///' | paste -sd'|')"
FRAMEWORK=$(ls "$OF"/libs/openFrameworks/*/*.cpp "$OF"/addons/{ofxEmscripten,ofxGui,ofxAssimpModelLoader}/src/*.cpp |
    grep -vE "ofDirectShow|ofGst|ofMediaFoundation|/communication/|ofFmod|ofOpenAL|ofRtAudio|ofAppGlut|ofAppGLFW|ofAppEGL|airo|ofGLRenderer.cpp|VideoGrabber|VideoPlayer" |
    grep -vE "/($PATCHED)$")
OBJECTS=() ; JOBS=() ; FAILED=0
for file in $FRAMEWORK "$BUILD"/of/*.cpp $(find "$BUILD/src" -name '*.cpp') "$HERE"/{main,web}.cpp; do
    # The editor has files with the same name in different folders.
    object="$BUILD/obj/$(echo "${file#"$BUILD"/}" | sed 's/.*\/of\/\(libs\|addons\)\///; s/.*web-ports\///; s/[^A-Za-z0-9]/_/g').o"
    OBJECTS+=("$object")
    if [ "$object" -nt "$file" ]; then
        case "$file" in
            "$BUILD"/src/*|"$HERE"/*) [ -n "$(find "$BUILD/src" "$HERE" -name '*.h' -newer "$object")" ] || continue ;;
            *) continue ;;
        esac
    fi
    em++ "@$BUILD/flags.rsp" -c "$file" -o "$object" & JOBS+=($!)
    while [ "$(jobs -rp | wc -l)" -ge "${PARALLEL:-10}" ]; do sleep 0.05; done
done
for job in ${JOBS[@]+"${JOBS[@]}"}; do wait "$job" || FAILED=1; done
[ "$FAILED" = 0 ]

LIBRARIES=$(find "$OF/libs" -name '*.a' | grep -vE "opencv|cairo|pixman")
printf '%s\n' "${OBJECTS[@]}" $LIBRARIES > "$BUILD/link.rsp"
em++ -O3 -fexceptions "@$BUILD/link.rsp" -o "$OUT/editor.js" \
    -sMIN_WEBGL_VERSION=2 -sMAX_WEBGL_VERSION=2 -sFULL_ES3=1 -sGL_ENABLE_GET_PROC_ADDRESS=1 \
    -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=268435456 -sSTACK_SIZE=4194304 -sENVIRONMENT=web \
    -sFORCE_FILESYSTEM=1 -sLZ4=1 -lembind -sEXPORTED_RUNTIME_METHODS=ccall,FS,UTF8ToString \
    -sEXPORTED_FUNCTIONS=_main,_openChosenFile \
    --preload-file "$BUILD/data@/data"

# Licences of everything compiled into the page.
for file in "$DEP/OFL.txt" "$OF/LICENSE.md" "$OF"/libs/{assimp,brotli,fmt,freetype,glm,json,libpng,libxml2,pugixml,svgtiny,tess2,utf8,zlib}/license/* \
    "$OF/libs/uriparser/license/COPYING.BSD-3-Clause" "$OF/libs/FreeImage/license/license-fi.txt"; do
    case "$file" in *GPLv2.TXT) continue ;; esac
    name="${file#"$OF"/}"; printf '\n======== %s ========\n\n' "${name#"$DEP"/}"; cat "$file"
done | tr -d '\r' > "$OUT/licenses.txt"
ls -la "$OUT"
