// Browser version of src/main.cpp.
#include "ofMain.h"
#include "ofAppGLFWWindow.h"
#include "app/application.h"
#include <emscripten/em_js.h>

EM_JS(void, reportReady, (), { Module.onReady(); });

namespace
{
  Application * application = nullptr;

  class WebApplication : public Application
  {
  public:

    explicit WebApplication(std::shared_ptr<ofAppGLFWWindow> page_window) : window(page_window) {}

    // Order of the listeners does not matter: the size is read again by every draw call.
    void update() 
    {
      if (window->fitToPage())
        ofEvents().notifyWindowResized(window->getWidth(), window->getHeight());
      Application::update();
    }

    void draw()
    {
      Application::draw();
      if (!is_ready) {
        is_ready = true;
        reportReady();
      }
    }

  private:

    std::shared_ptr<ofAppGLFWWindow> window;
    bool is_ready = false;
  };
}

extern "C" EMSCRIPTEN_KEEPALIVE void openChosenFile(const char * path, int is_model)
{
  application->openFromWeb(path, is_model != 0);
}

int main()
{
  auto window = std::make_shared<ofAppGLFWWindow>();
  ofGetMainLoop()->addWindow(window);
  ofGLESWindowSettings settings;
  settings.setSize(1280, 720);
  settings.windowMode = OF_WINDOW;
  window->setup(settings);
  auto app = std::make_shared<WebApplication>(window);
  application = app.get();
  ofRunApp(window, app);
  ofRunMainLoop();
}
