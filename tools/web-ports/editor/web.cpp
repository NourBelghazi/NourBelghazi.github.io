#include "web.h"
#include "ofAppGLFWWindow.h"
#include "ofGLProgrammableRenderer.h"
#include <GLFW/glfw3.h>
#include <emscripten/em_js.h>
#include <emscripten/html5.h>

EM_JS(void, webAskForFile, (int is_model), { Module.askForFile(is_model !== 0); });
EM_JS(void, webDownload, (const char * path), { Module.downloadFile(UTF8ToString(path)); });
EM_JS(void, webDownloadFolder, (const char * path), { Module.downloadFolder(UTF8ToString(path)); });
EM_JS(int, webModifiers, (), { return Module.modifiers; });
EM_JS(void, webSetCursor, (const char * name), { Module.canvas.style.cursor = UTF8ToString(name); });

int glfwGetKey(GLFWwindow *, int key)
{
  // bits: shift, control, alt, super. Both sides of the keyboard give the same answer.
  const int bit = (key - GLFW_KEY_LEFT_SHIFT) % 4;
  return (webModifiers() >> bit) & 1;
}

GLFWcursor * glfwCreateStandardCursor(int shape)
{
  const char * name = "default";
  if (shape == GLFW_POINTING_HAND_CURSOR) name = "pointer";
  if (shape == GLFW_CROSSHAIR_CURSOR) name = "crosshair";
  if (shape == GLFW_RESIZE_NWSE_CURSOR) name = "nwse-resize";
  if (shape == GLFW_RESIZE_ALL_CURSOR) name = "move";
  if (shape == GLFW_NOT_ALLOWED_CURSOR) name = "not-allowed";
  return reinterpret_cast<GLFWcursor *>(const_cast<char *>(name));
}

void glfwSetCursor(GLFWwindow *, GLFWcursor * cursor)
{
  webSetCursor(reinterpret_cast<const char *>(cursor));
}

bool ofAppGLFWWindow::fitToPage()
{
  // The panels need 1280 x 720: on a smaller page, the canvas keeps that size and is scaled down.
  double css_width = 0.0;
  double css_height = 0.0;
  emscripten_get_element_css_size("#canvas", &css_width, &css_height);
  if (css_width < 1.0 || css_height < 1.0)
    return false;
  const double scale = std::max({ 1.0, 1280.0 / css_width, 720.0 / css_height });
  const int width = static_cast<int>(css_width * scale);
  const int height = static_cast<int>(css_height * scale);
  int current_width = 0;
  int current_height = 0;
  emscripten_get_canvas_element_size("#canvas", &current_width, &current_height);
  if (width == current_width && height == current_height)
    return false;
  emscripten_set_canvas_element_size("#canvas", width, height);
  return true;
}

void web::askForFile(bool is_model) { webAskForFile(is_model ? 1 : 0); }
void web::download(const std::string & path) { webDownload(path.c_str()); }
void web::downloadFolder(const std::string & folder) { webDownloadFolder(folder.c_str()); }

float web::readDepth(GLuint depth_texture, int x, int y)
{
  static GLuint program = 0;
  static GLuint framebuffer = 0;
  static GLuint vertex_array = 0;
  if (program == 0) {
    const char * vertex = "#version 300 es\n"
      "void main() { gl_Position = vec4(0.0, 0.0, 0.0, 1.0); gl_PointSize = 1.0; }";
    const char * fragment = "#version 300 es\n"
      "precision highp float; uniform highp sampler2D depth; uniform ivec2 pixel; out vec4 color;\n"
      "void main() { color = vec4(texelFetch(depth, pixel, 0).r); }";
    program = glCreateProgram();
    for (const auto & [type, source] : { std::pair{ GL_VERTEX_SHADER, vertex }, std::pair{ GL_FRAGMENT_SHADER, fragment } }) {
      const GLuint shader = glCreateShader(type);
      glShaderSource(shader, 1, &source, nullptr);
      glCompileShader(shader);
      glAttachShader(program, shader);
    }
    glLinkProgram(program);
    GLuint target = 0;
    glGenTextures(1, &target);
    glBindTexture(GL_TEXTURE_2D, target);
    glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGBA32F, 1, 1);
    glBindTexture(GL_TEXTURE_2D, 0);
    glGenFramebuffers(1, &framebuffer);
    GLint previous = 0;
    glGetIntegerv(GL_FRAMEBUFFER_BINDING, &previous);
    glBindFramebuffer(GL_FRAMEBUFFER, framebuffer);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, target, 0);
    glBindFramebuffer(GL_FRAMEBUFFER, previous);
    glGenVertexArrays(1, &vertex_array);
  }

  GLint previous_framebuffer = 0, previous_program = 0, previous_array = 0;
  GLint viewport[4];
  glGetIntegerv(GL_FRAMEBUFFER_BINDING, &previous_framebuffer);
  glGetIntegerv(GL_CURRENT_PROGRAM, &previous_program);
  glGetIntegerv(GL_VERTEX_ARRAY_BINDING, &previous_array);
  glGetIntegerv(GL_VIEWPORT, viewport);
  const GLboolean depth_test = glIsEnabled(GL_DEPTH_TEST);
  const GLboolean blend = glIsEnabled(GL_BLEND);

  glBindFramebuffer(GL_FRAMEBUFFER, framebuffer);
  glViewport(0, 0, 1, 1);
  glDisable(GL_DEPTH_TEST);
  glDisable(GL_BLEND);
  glUseProgram(program);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, depth_texture);
  glUniform1i(glGetUniformLocation(program, "depth"), 0);
  glUniform2i(glGetUniformLocation(program, "pixel"), x, y);
  glBindVertexArray(vertex_array);
  glDrawArrays(GL_POINTS, 0, 1);
  float value[4] = { 1.0f, 1.0f, 1.0f, 1.0f };
  glReadPixels(0, 0, 1, 1, GL_RGBA, GL_FLOAT, value);

  glBindTexture(GL_TEXTURE_2D, 0);
  glBindVertexArray(previous_array);
  glUseProgram(previous_program);
  glBindFramebuffer(GL_FRAMEBUFFER, previous_framebuffer);
  glViewport(viewport[0], viewport[1], viewport[2], viewport[3]);
  if (depth_test) glEnable(GL_DEPTH_TEST);
  if (blend) glEnable(GL_BLEND);
  return value[0];
}

void web::uploadEnvironment(ofFloatImage & image)
{
  const ofFloatPixels & pixels = image.getPixels();
  const size_t count = pixels.getWidth() * pixels.getHeight();
  const size_t channels = pixels.getNumChannels();
  std::vector<float> rgba(count * 4, 1.0f);
  for (size_t i = 0; i < count; i++)
    for (size_t c = 0; c < 3; c++)
      rgba[i * 4 + c] = std::min(pixels[i * channels + std::min(c, channels - 1)], 65000.0f);
  image.setUseTexture(true);
  ofTexture & texture = image.getTexture();
  texture.allocate(pixels.getWidth(), pixels.getHeight(), GL_RGBA16F, false);
  glBindTexture(GL_TEXTURE_2D, texture.getTextureData().textureID);
  glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA16F, pixels.getWidth(), pixels.getHeight(), 0, GL_RGBA, GL_FLOAT, rgba.data());
  glGenerateMipmap(GL_TEXTURE_2D);
  glBindTexture(GL_TEXTURE_2D, 0);
}

void web::drawLines(const ofVboMesh & lines)
{
  auto renderer = std::dynamic_pointer_cast<ofGLProgrammableRenderer>(ofGetGLRenderer());
  renderer->disableLinesShaders();
  lines.draw();
  renderer->enableLinesShaders();
}

// The prebuilt assimp comes from a newer compiler, whose standard library hashes strings with this
// function. Ours hashes them inline: giving the same result keeps both sides consistent.
namespace std::inline __2
{
  size_t __hash_memory(const void * data, size_t size) noexcept
  {
    return hash<string_view>{}(string_view(static_cast<const char *>(data), size));
  }
}

// Same reason: standard C function missing from our version of the C library.
extern "C" void * reallocarray(void * memory, size_t count, size_t size)
{
  if (size != 0 && count > SIZE_MAX / size) {
    errno = ENOMEM;
    return nullptr;
  }
  return realloc(memory, count * size);
}
