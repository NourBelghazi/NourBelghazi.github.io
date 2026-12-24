#!/usr/bin/env bash
# Compiles normal-mapping-renderer to WebAssembly, into games/renderer.
# Needs Emscripten 4.0.4 in the PATH, python with Pillow, and:
#   SRC  clone of github.com/NourBelghazi/normal-mapping-renderer
#   DEP  directory with clones of imgui (v1.92.0), DirectXMath, cgltf, MikkTSpace and stb
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../../games/renderer"
BUILD="${BUILD:-$SRC/build-web}"
mkdir -p "$BUILD/data/assets" "$BUILD/data/shaders" "$OUT"

# The base color only needs 8-bit colors: JPEG makes the download 6 MB lighter. stb_image looks at
# the content of a file, not at its name, so the glTF file does not change. Normals stay lossless.
python - "$SRC/assets" "$BUILD/data/assets" <<'PY'
import pathlib, shutil, sys
from PIL import Image
source, target = map(pathlib.Path, sys.argv[1:])
for name in ("sci_fi_helmet/SciFiHelmet.gltf", "sci_fi_helmet/SciFiHelmet.bin",
             "sci_fi_helmet/SciFiHelmet_BaseColor.png", "sci_fi_helmet/SciFiHelmet_Normal.png",
             "cobblestone/base_color.jpg", "cobblestone/normal.png"):
    (target / name).parent.mkdir(parents=True, exist_ok=True)
    if name.endswith("BaseColor.png"):
        Image.open(source / name).convert("RGB").save(target / name, "JPEG", quality=92, subsampling=0)
    elif name.endswith("ormal.png"):
        Image.open(source / name).save(target / name, "PNG", optimize=True)
    else:
        shutil.copy(source / name, target / name)
PY
cp "$HERE"/shaders/*.glsl "$BUILD/data/shaders/"

FLAGS=(-O2 -fexceptions -D_XM_NO_INTRINSICS_
    -I"$HERE/shims" -I"$HERE" -I"$SRC/src" -I"$DEP/imgui" -I"$DEP/DirectXMath/Inc"
    -I"$DEP/cgltf" -I"$DEP/MikkTSpace" -I"$DEP/stb")
SOURCES=("$HERE"/{main,platform,gl_renderer}.cpp
    "$SRC"/src/app/user_interface.cpp
    "$SRC"/src/scene/{camera,gltf_loader,image,mesh,mipmaps,scene,tangents,third_party_implementations}.cpp
    "$DEP"/imgui/{imgui,imgui_draw,imgui_tables,imgui_widgets,backends/imgui_impl_opengl3}.cpp)
OBJECTS=() ; JOBS=()
emcc "${FLAGS[@]}" -c "$DEP/MikkTSpace/mikktspace.c" -o "$BUILD/mikktspace.o"
OBJECTS+=("$BUILD/mikktspace.o")
for file in "${SOURCES[@]}"; do
    object="$BUILD/$(basename "$file" .cpp).o"
    OBJECTS+=("$object")
    # Recompile only what changed; headers of the port count as changes to the port itself.
    if [ "$object" -nt "$file" ] && [ -z "$(find "$HERE" -name '*.h' -newer "$object")" ]; then continue; fi
    em++ -std=c++20 "${FLAGS[@]}" -c "$file" -o "$object" & JOBS+=($!)
    while [ "$(jobs -rp | wc -l)" -ge 6 ]; do sleep 0.1; done
done
for job in ${JOBS[@]+"${JOBS[@]}"}; do wait "$job"; done

em++ -O2 -fexceptions "${OBJECTS[@]}" -o "$OUT/renderer.js" \
    -sMIN_WEBGL_VERSION=2 -sMAX_WEBGL_VERSION=2 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=134217728 \
    -sSTACK_SIZE=1048576 -sENVIRONMENT=web -sEXPORTED_FUNCTIONS=_main,_malloc,_free \
    -sEXPORTED_RUNTIME_METHODS=stringToNewUTF8,UTF8ToString -sDEFAULT_LIBRARY_FUNCS_TO_INCLUDE='$stringToNewUTF8' \
    --preload-file "$BUILD/data@/"

# Licences of the libraries compiled into the page.
{
    for file in "$DEP"/{imgui/LICENSE.txt,DirectXMath/LICENSE,cgltf/LICENSE,stb/LICENSE}; do
        printf '\n======== %s ========\n\n' "${file#"$DEP"/}"; cat "$file"
    done
    printf '\n======== MikkTSpace ========\n\n'; sed -n '1,/\*\//d;/\*\//q;p' "$DEP/MikkTSpace/mikktspace.h"
} | tr -d '\r' > "$OUT/licenses.txt"
ls -la "$OUT"
