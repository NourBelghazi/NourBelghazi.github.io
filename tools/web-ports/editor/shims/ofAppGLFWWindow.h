// Browser window with the name the editor expects. The canvas always fills the page.
#pragma once

#include "ofxAppEmscriptenWindow.h"

struct GLFWwindow;

class ofAppGLFWWindow : public ofxAppEmscriptenWindow
{
public:

  GLFWwindow * getGLFWWindow() { return reinterpret_cast<GLFWwindow *>(this); }

  void setWindowShape(int, int) override { fitToPage(); }
  void setWindowPosition(int, int) override {}
  // Returns true when the size of the canvas changed.
  bool fitToPage();
};
