// WebGL2 version of src/gpu/imgui_backend.h, with the same interface.
#pragma once

namespace gpu {

class CommandList {};
class CommandQueue {};
class Device {};

class ImGuiBackend {
public:
    ImGuiBackend(const Device& device, const CommandQueue& queue);
    ~ImGuiBackend();
    ImGuiBackend(const ImGuiBackend&) = delete;
    ImGuiBackend& operator=(const ImGuiBackend&) = delete;
    ImGuiBackend(ImGuiBackend&&) = delete;
    ImGuiBackend& operator=(ImGuiBackend&&) = delete;

    void beginFrame();
    void draw(CommandList& commandList);
};

} // namespace gpu
