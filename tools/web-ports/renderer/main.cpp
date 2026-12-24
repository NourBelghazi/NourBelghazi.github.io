// Browser version of src/app/{main,app}.cpp.
#include "app/user_interface.h"
#include "gl_renderer.h"
#include "scene/scene.h"

#include <backends/imgui_impl_opengl3.h>
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <emscripten/em_js.h>
#include <emscripten/emscripten.h>
#include <emscripten/html5.h>
#include <exception>
#include <imgui.h>
#include <memory>
#include <stdexcept>

gpu::ImGuiBackend::ImGuiBackend(const Device& /*device*/, const CommandQueue& /*queue*/) {
    if (!ImGui_ImplOpenGL3_Init("#version 300 es")) {
        throw std::runtime_error("Initialize the OpenGL backend of ImGui failed");
    }
}
gpu::ImGuiBackend::~ImGuiBackend() {
    ImGui_ImplOpenGL3_Shutdown();
}
void gpu::ImGuiBackend::beginFrame() {
    ImGui_ImplOpenGL3_NewFrame();
}
void gpu::ImGuiBackend::draw(CommandList& /*commandList*/) {
    ImGui_ImplOpenGL3_RenderDrawData(ImGui::GetDrawData());
}

// Same role as src/gpu/gpu_timer.cpp. Some browsers do not give access to GPU times.
EM_JS(int, hasGpuTimer, (), {
    Module.timer = GLctx.getExtension("EXT_disjoint_timer_query_webgl2");
    Module.queries = [];
    Module.gpuMilliseconds = 0;
    return Module.timer ? 1 : 0;
});
EM_JS(void, startGpuTimer, (), {
    if (!Module.timer) return;
    while (Module.queries.length) {
        const oldest = Module.queries[0];
        if (!GLctx.getQueryParameter(oldest, GLctx.QUERY_RESULT_AVAILABLE)) break;
        if (!GLctx.getParameter(Module.timer.GPU_DISJOINT_EXT)) {
            const now = GLctx.getQueryParameter(oldest, GLctx.QUERY_RESULT) / 1e6;
            Module.gpuMilliseconds += (now - Module.gpuMilliseconds) * 0.05;
        }
        GLctx.deleteQuery(oldest);
        Module.queries.shift();
    }
    Module.query = Module.queries.length < 4 ? GLctx.createQuery() : null;
    if (Module.query) GLctx.beginQuery(Module.timer.TIME_ELAPSED_EXT, Module.query);
});
EM_JS(void, stopGpuTimer, (), {
    if (!Module.query) return;
    GLctx.endQuery(Module.timer.TIME_ELAPSED_EXT);
    Module.queries.push(Module.query);
    Module.query = null;
});
EM_JS(double, gpuMilliseconds, (), { return Module.gpuMilliseconds; });

// "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x2786) Direct3D11 ..., D3D11)" -> the middle part.
EM_JS(char*, readGpuName, (), {
    const info = GLctx.getExtension("WEBGL_debug_renderer_info");
    const full = String(GLctx.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : GLctx.RENDERER));
    const parts = full.startsWith("ANGLE (") ? full.slice(7, -1).split(", ") : [full];
    const name = parts[1] || parts[0];
    return stringToNewUTF8(name.split(" (0x")[0].split(" Direct3D")[0].split(" OpenGL")[0]);
});

EM_JS(void, reportReady, (), { if (Module.onReady) Module.onReady(); });
EM_JS(void, reportError, (const char* message), {
    if (Module.onFailure) Module.onFailure(UTF8ToString(message));
});

namespace {

struct App {
    scene::Scene scene = scene::loadShowcaseScene("/assets");
    app::Controls controls;
    web::GlRenderer renderer{scene};
    gpu::Device device;
    gpu::CommandQueue queue;
    gpu::CommandList commandList;
    app::UserInterface interface{nullptr, device, queue};
    std::string gpuName;

    App() {
        char* name = readGpuName();
        gpuName = name;
        std::free(name);
        if (hasGpuTimer() == 0) {
            gpuName += " (no GPU timer)";
        }
    }

    void frame() {
        double cssWidth = 0.0;
        double cssHeight = 0.0;
        emscripten_get_element_css_size("#canvas", &cssWidth, &cssHeight);
        const double scale = emscripten_get_device_pixel_ratio();
        const int width = std::max(1, static_cast<int>(cssWidth * scale));
        const int height = std::max(1, static_cast<int>(cssHeight * scale));
        int currentWidth = 0;
        int currentHeight = 0;
        emscripten_get_canvas_element_size("#canvas", &currentWidth, &currentHeight);
        if (width != currentWidth || height != currentHeight) {
            emscripten_set_canvas_element_size("#canvas", width, height);
        }
        const gpu::Extent size = {.width = static_cast<std::uint32_t>(width),
                                  .height = static_cast<std::uint32_t>(height)};

        interface.update(controls, scene,
                         {.gpuName = gpuName,
                          .resolution = size,
                          .gpuMilliseconds = gpuMilliseconds()});
        startGpuTimer();
        renderer.draw(size, scene, controls.view);
        stopGpuTimer();
        interface.draw(commandList);
        renderer.present();
    }
};

std::unique_ptr<App> application;

} // namespace

int main() {
    try {
        EmscriptenWebGLContextAttributes attributes;
        emscripten_webgl_init_context_attributes(&attributes);
        attributes.majorVersion = 2;
        attributes.antialias = EM_FALSE;
        attributes.alpha = EM_FALSE;
        attributes.depth = EM_FALSE;
        attributes.powerPreference = EM_WEBGL_POWER_PREFERENCE_HIGH_PERFORMANCE;
        const EMSCRIPTEN_WEBGL_CONTEXT_HANDLE context =
            emscripten_webgl_create_context("#canvas", &attributes);
        if (context <= 0) {
            throw std::runtime_error("This browser does not support WebGL 2.");
        }
        emscripten_webgl_make_context_current(context);
        application = std::make_unique<App>();
        emscripten_set_main_loop([] {
            application->frame();
            static bool isFirst = true;
            if (isFirst) {
                isFirst = false;
                reportReady();
            }
        }, 0, false);
    } catch (const std::exception& error) {
        std::fprintf(stderr, "Fatal error: %s\n", error.what());
        reportError(error.what());
        return 1;
    }
    return 0;
}
