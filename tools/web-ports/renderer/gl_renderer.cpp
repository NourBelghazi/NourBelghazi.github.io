#include "gl_renderer.h"

#include "scene/mipmaps.h"

#include <DirectXMath.h>
#include <GLES2/gl2ext.h>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <fstream>
#include <sstream>
#include <stdexcept>

using namespace DirectX;

namespace web {
namespace {

// Same values as src/renderer/scene_renderer.{h,cpp} and src/gpu/root_signature.cpp.
constexpr std::array<float, 4> kBackgroundColor = {0.012F, 0.014F, 0.02F, 1.0F};
constexpr float kAmbientIntensity = 0.1F;
constexpr float kMaxAnisotropy = 8.0F;

constexpr std::array<std::array<const char*, 2>, 5> kViewShaders = {{
    {"litGeometryNormal", "litMappedNormal"},
    {"showGeometryNormal", "showMappedNormal"},
    {"showTangent", "showTangent"},
    {"showBitangent", "showBitangent"},
    {"showUv", "showUv"},
}};

std::string readFile(const char* path) {
    std::ifstream file(path);
    if (!file) {
        throw std::runtime_error(std::string("Cannot open ") + path);
    }
    std::ostringstream content;
    content << file.rdbuf();
    return content.str();
}

GLuint compile(GLenum stage, const std::string& defines, const std::string& source) {
    const std::string text = "#version 300 es\nprecision highp float;\n" + defines + source;
    const char* pointer = text.c_str();
    const GLuint shader = glCreateShader(stage);
    glShaderSource(shader, 1, &pointer, nullptr);
    glCompileShader(shader);
    GLint isCompiled = 0;
    glGetShaderiv(shader, GL_COMPILE_STATUS, &isCompiled);
    if (isCompiled == 0) {
        std::array<char, 2048> log = {};
        glGetShaderInfoLog(shader, log.size(), nullptr, log.data());
        throw std::runtime_error("Compile shader failed: " + std::string(log.data()));
    }
    return shader;
}

GLuint link(const std::string& defines, const std::string& source) {
    const GLuint program = glCreateProgram();
    glAttachShader(program, compile(GL_VERTEX_SHADER, "#define VERTEX\n" + defines, source));
    glAttachShader(program, compile(GL_FRAGMENT_SHADER, defines, source));
    glLinkProgram(program);
    GLint isLinked = 0;
    glGetProgramiv(program, GL_LINK_STATUS, &isLinked);
    if (isLinked == 0) {
        throw std::runtime_error("Link shaders failed");
    }
    return program;
}

GLuint uploadTexture(const std::vector<scene::Image>& mipChain, GLenum format) {
    GLuint texture = 0;
    glGenTextures(1, &texture);
    glBindTexture(GL_TEXTURE_2D, texture);
    for (std::size_t level = 0; level < mipChain.size(); ++level) {
        const scene::Image& image = mipChain[level];
        glTexImage2D(GL_TEXTURE_2D, static_cast<GLint>(level), static_cast<GLint>(format),
                     static_cast<GLsizei>(image.width), static_cast<GLsizei>(image.height), 0,
                     GL_RGBA, GL_UNSIGNED_BYTE, image.rgba.data());
    }
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAX_LEVEL, static_cast<GLint>(mipChain.size()) - 1);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
    const auto* extensions = reinterpret_cast<const char*>(glGetString(GL_EXTENSIONS));
    if (std::string(extensions).find("texture_filter_anisotropic") != std::string::npos) {
        float limit = 1.0F;
        glGetFloatv(GL_MAX_TEXTURE_MAX_ANISOTROPY_EXT, &limit);
        glTexParameterf(GL_TEXTURE_2D, GL_TEXTURE_MAX_ANISOTROPY_EXT,
                        std::min(limit, kMaxAnisotropy));
    }
    return texture;
}

GLuint uploadMesh(const scene::Mesh& mesh) {
    GLuint vertexArray = 0;
    std::array<GLuint, 2> buffers = {};
    glGenVertexArrays(1, &vertexArray);
    glBindVertexArray(vertexArray);
    glGenBuffers(2, buffers.data());
    glBindBuffer(GL_ARRAY_BUFFER, buffers[0]);
    glBufferData(GL_ARRAY_BUFFER,
                 static_cast<GLsizeiptr>(mesh.vertices.size() * sizeof(scene::Vertex)),
                 mesh.vertices.data(), GL_STATIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, buffers[1]);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER,
                 static_cast<GLsizeiptr>(mesh.indices.size() * sizeof(std::uint32_t)),
                 mesh.indices.data(), GL_STATIC_DRAW);
    const auto attribute = [](GLuint index, GLint count, std::size_t offset) {
        glEnableVertexAttribArray(index);
        glVertexAttribPointer(index, count, GL_FLOAT, GL_FALSE, sizeof(scene::Vertex),
                              reinterpret_cast<const void*>(offset));
    };
    attribute(0, 3, offsetof(scene::Vertex, position));
    attribute(1, 3, offsetof(scene::Vertex, normal));
    attribute(2, 2, offsetof(scene::Vertex, uv));
    attribute(3, 4, offsetof(scene::Vertex, tangent));
    glBindVertexArray(0);
    return vertexArray;
}

} // namespace

GlRenderer::GlRenderer(const scene::Scene& scene) {
    const std::string source = readFile("/shaders/surface.glsl");
    for (std::size_t view = 0; view < kViewShaders.size(); ++view) {
        for (std::size_t side = 0; side < 2; ++side) {
            const GLuint id =
                link(std::string("#define ENTRY ") + kViewShaders[view][side] + "\n", source);
            const auto uniform = [&](const char* name) { return glGetUniformLocation(id, name); };
            programs_[view][side] = {.id = id,
                                     .viewProjection = uniform("viewProjection"),
                                     .cameraPosition = uniform("cameraPosition"),
                                     .reliefStrength = uniform("reliefStrength"),
                                     .lightPosition = uniform("lightPosition"),
                                     .lightIntensity = uniform("lightIntensity"),
                                     .lightColor = uniform("lightColor"),
                                     .ambientIntensity = uniform("ambientIntensity"),
                                     .world = uniform("world"),
                                     .shininess = uniform("shininess"),
                                     .specularStrength = uniform("specularStrength")};
            glUseProgram(id);
            glUniform1i(uniform("baseColorTexture"), 0);
            glUniform1i(uniform("normalTexture"), 1);
        }
    }
    presentProgram_ = link("", readFile("/shaders/present.glsl"));
    glGenVertexArrays(1, &emptyVertexArray_);

    for (const scene::Object& object : scene.objects) {
        const scene::Material& material = object.model.material;
        models_.push_back(
            {.vertexArray = uploadMesh(object.model.mesh),
             .indexCount = static_cast<GLsizei>(object.model.mesh.indices.size()),
             .baseColor = uploadTexture(scene::buildColorMipChain(material.baseColor),
                                        GL_SRGB8_ALPHA8),
             .normal = uploadTexture(scene::buildNormalMipChain(material.normal), GL_RGBA8)});
    }
}

void GlRenderer::resizeTarget(const gpu::Extent& size) {
    if (size.width == size_.width && size.height == size_.height) {
        return;
    }
    size_ = size;
    glDeleteFramebuffers(1, &framebuffer_);
    glDeleteTextures(1, &color_);
    glDeleteRenderbuffers(1, &depth_);

    const auto width = static_cast<GLsizei>(size.width);
    const auto height = static_cast<GLsizei>(size.height);
    glGenTextures(1, &color_);
    glBindTexture(GL_TEXTURE_2D, color_);
    glTexStorage2D(GL_TEXTURE_2D, 1, GL_SRGB8_ALPHA8, width, height);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
    glGenRenderbuffers(1, &depth_);
    glBindRenderbuffer(GL_RENDERBUFFER, depth_);
    glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH_COMPONENT32F, width, height);
    glGenFramebuffers(1, &framebuffer_);
    glBindFramebuffer(GL_FRAMEBUFFER, framebuffer_);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, color_, 0);
    glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER, depth_);
}

void GlRenderer::draw(const gpu::Extent& size, const scene::Scene& scene,
                      const renderer::ViewSettings& settings) {
    resizeTarget(size);
    glBindFramebuffer(GL_FRAMEBUFFER, framebuffer_);
    glViewport(0, 0, static_cast<GLsizei>(size.width), static_cast<GLsizei>(size.height));
    glDisable(GL_SCISSOR_TEST);
    glDisable(GL_BLEND);
    glEnable(GL_DEPTH_TEST);
    glDepthFunc(GL_LESS);
    glDepthMask(GL_TRUE);
    glEnable(GL_CULL_FACE);
    glCullFace(GL_BACK);
    glFrontFace(GL_CCW);
    glClearColor(kBackgroundColor[0], kBackgroundColor[1], kBackgroundColor[2],
                 kBackgroundColor[3]);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    const auto& programs = programs_[static_cast<std::size_t>(settings.surfaceView)];
    const float column =
        std::clamp(settings.splitPosition, 0.0F, 1.0F) * static_cast<float>(size.width);
    const auto split = static_cast<GLint>(std::lround(column));
    const auto drawColumns = [&](GLint left, GLint right, const Program& program) {
        if (left == right) {
            return;
        }
        glScissor(left, 0, right - left, static_cast<GLsizei>(size.height));
        drawSide(program, scene, settings);
    };
    glEnable(GL_SCISSOR_TEST);
    drawColumns(0, split, programs[0]);
    drawColumns(split, static_cast<GLint>(size.width), programs[1]);
    glDisable(GL_SCISSOR_TEST);
    glBindVertexArray(0);
}

void GlRenderer::drawSide(const Program& program, const scene::Scene& scene,
                          const renderer::ViewSettings& settings) const {
    const float aspectRatio = static_cast<float>(size_.width) / static_cast<float>(size_.height);
    // DirectXMath multiplies row vectors and stores rows. Read as columns by GLSL, the same bytes
    // give the matrix to multiply with column vectors: no transposition is needed.
    XMFLOAT4X4 viewProjection;
    XMStoreFloat4x4(&viewProjection, scene.camera.viewProjection(aspectRatio));
    const XMFLOAT3 cameraPosition = scene.camera.position();
    const XMFLOAT3 lightPosition = scene.light.position();

    glUseProgram(program.id);
    glUniformMatrix4fv(program.viewProjection, 1, GL_FALSE, &viewProjection.m[0][0]);
    glUniform3fv(program.cameraPosition, 1, &cameraPosition.x);
    glUniform1f(program.reliefStrength, settings.reliefStrength);
    glUniform3fv(program.lightPosition, 1, &lightPosition.x);
    glUniform1f(program.lightIntensity, scene.light.intensity);
    glUniform3fv(program.lightColor, 1, &scene.light.color.x);
    glUniform1f(program.ambientIntensity, kAmbientIntensity);

    for (std::size_t index = 0; index < models_.size(); ++index) {
        const GpuModel& model = models_[index];
        const scene::Object& object = scene.objects[index];
        XMFLOAT4X4 world;
        XMStoreFloat4x4(&world, XMMatrixTranslationFromVector(XMLoadFloat3(&object.position)));
        glUniformMatrix4fv(program.world, 1, GL_FALSE, &world.m[0][0]);
        glUniform1f(program.shininess, object.model.material.shininess);
        glUniform1f(program.specularStrength, object.model.material.specularStrength);
        glActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, model.baseColor);
        glActiveTexture(GL_TEXTURE1);
        glBindTexture(GL_TEXTURE_2D, model.normal);
        glActiveTexture(GL_TEXTURE0);
        glBindVertexArray(model.vertexArray);
        glDrawElements(GL_TRIANGLES, model.indexCount, GL_UNSIGNED_INT, nullptr);
    }
}

void GlRenderer::present() const {
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    glDisable(GL_DEPTH_TEST);
    glDisable(GL_CULL_FACE);
    glDisable(GL_BLEND);
    glDisable(GL_SCISSOR_TEST);
    glUseProgram(presentProgram_);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, color_);
    glBindVertexArray(emptyVertexArray_);
    glDrawArrays(GL_TRIANGLES, 0, 3);
    glBindVertexArray(0);
}

} // namespace web
