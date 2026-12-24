// Browser version of the Win32 backend of ImGui: canvas size, clock, mouse, touch and cursor.
// Like on Windows, ImGui works in physical pixels.
#include "imgui_impl_win32.h"

#include <algorithm>
#include <cmath>
#include <emscripten/em_js.h>
#include <emscripten/emscripten.h>
#include <emscripten/html5.h>
#include <imgui.h>

namespace {

double lastFrameTime = 0.0;

} // namespace

extern "C" {

EMSCRIPTEN_KEEPALIVE void onPointerMove(float x, float y) {
    ImGui::GetIO().AddMousePosEvent(x, y);
}
EMSCRIPTEN_KEEPALIVE void onPointerButton(int button, int isDown) {
    ImGui::GetIO().AddMouseButtonEvent(button, isDown != 0);
}
EMSCRIPTEN_KEEPALIVE void onWheel(float notches) {
    ImGui::GetIO().AddMouseWheelEvent(0.0F, notches);
}
}

// One finger acts as the mouse, two fingers pinch to zoom.
EM_JS(void, listenToPointer, (), {
    const canvas = Module.canvas;
    const touches = new Map();
    let pinch = 0;
    const move = event => {
        const box = canvas.getBoundingClientRect();
        _onPointerMove((event.clientX - box.left) * canvas.width / box.width,
                       (event.clientY - box.top) * canvas.height / box.height);
    };
    const spread = () => {
        const [a, b] = [...touches.values()];
        return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const button = event => event.button === 2 ? 1 : event.button === 1 ? 2 : 0;
    canvas.addEventListener("pointerdown", event => {
        canvas.setPointerCapture(event.pointerId);
        if (event.pointerType === "touch") {
            touches.set(event.pointerId, {x: event.clientX, y: event.clientY});
            if (touches.size === 2) {
                _onPointerButton(0, 0);
                pinch = spread();
            }
            if (touches.size > 1) return;
        }
        move(event);
        _onPointerButton(button(event), 1);
    });
    canvas.addEventListener("pointermove", event => {
        if (touches.has(event.pointerId)) {
            touches.set(event.pointerId, {x: event.clientX, y: event.clientY});
        }
        if (touches.size === 2) {
            const now = spread();
            // 0.9 is the zoom factor of one wheel notch.
            if (pinch > 0 && now > 0) _onWheel(Math.log(pinch / now) / Math.log(0.9));
            pinch = now;
        } else if (touches.size < 2) {
            move(event);
        }
    });
    const release = event => {
        touches.delete(event.pointerId);
        pinch = 0;
        _onPointerButton(button(event), 0);
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("contextmenu", event => event.preventDefault());
    canvas.addEventListener("wheel", event => {
        event.preventDefault();
        const pixels = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1);
        _onWheel(-pixels / 100);
    }, {passive: false});
});

EM_JS(void, setCanvasCursor, (int isResizing), {
    Module.canvas.style.cursor = isResizing ? "ew-resize" : "default";
});

bool ImGui_ImplWin32_Init(void* /*window*/) {
    ImGui::GetIO().BackendPlatformName = "browser";
    listenToPointer();
    lastFrameTime = emscripten_get_now();
    return true;
}

void ImGui_ImplWin32_Shutdown() {}

void ImGui_ImplWin32_NewFrame() {
    ImGuiIO& io = ImGui::GetIO();
    int width = 0;
    int height = 0;
    emscripten_get_canvas_element_size("#canvas", &width, &height);
    io.DisplaySize = {static_cast<float>(width), static_cast<float>(height)};

    // A hidden tab stops drawing: do not make up for the lost time.
    constexpr double longestFrame = 0.1;
    const double now = emscripten_get_now();
    io.DeltaTime = static_cast<float>(std::clamp((now - lastFrameTime) / 1000.0, 1e-4, longestFrame));
    lastFrameTime = now;

    static int wasResizing = -1;
    const int isResizing = ImGui::GetMouseCursor() == ImGuiMouseCursor_ResizeEW ? 1 : 0;
    if (isResizing != wasResizing) {
        setCanvasCursor(isResizing);
        wasResizing = isResizing;
    }
}

float ImGui_ImplWin32_GetDpiScaleForHwnd(void* /*window*/) {
    return static_cast<float>(emscripten_get_device_pixel_ratio());
}
