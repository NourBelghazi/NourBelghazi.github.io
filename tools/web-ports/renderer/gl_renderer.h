// WebGL2 counterpart of src/renderer/scene_renderer.h: same scene, same views, same split screen.
#pragma once

#include "gpu/render_target.h"
#include "renderer/view_settings.h"
#include "scene/scene.h"

#include <GLES3/gl3.h>
#include <array>
#include <string>
#include <vector>

namespace web {

class GlRenderer {
public:
    explicit GlRenderer(const scene::Scene& scene);

    // Draws the scene to the sRGB target, and leaves it bound for the interface.
    void draw(const gpu::Extent& size, const scene::Scene& scene,
              const renderer::ViewSettings& settings);
    // Copies the target to the canvas.
    void present() const;

private:
    struct Program {
        GLuint id = 0;
        GLint viewProjection = -1, cameraPosition = -1, reliefStrength = -1, lightPosition = -1,
              lightIntensity = -1, lightColor = -1, ambientIntensity = -1, world = -1,
              shininess = -1, specularStrength = -1;
    };
    struct GpuModel {
        GLuint vertexArray = 0;
        GLsizei indexCount = 0;
        GLuint baseColor = 0;
        GLuint normal = 0;
    };

    void resizeTarget(const gpu::Extent& size);
    void drawSide(const Program& program, const scene::Scene& scene,
                  const renderer::ViewSettings& settings) const;

    // Indexed by SurfaceView: without normal mapping, then with it.
    std::array<std::array<Program, 2>, 5> programs_;
    // In the same order as the objects of the scene.
    std::vector<GpuModel> models_;
    GLuint presentProgram_ = 0;
    GLuint emptyVertexArray_ = 0;
    GLuint framebuffer_ = 0;
    GLuint color_ = 0;
    GLuint depth_ = 0;
    gpu::Extent size_;
};

} // namespace web
