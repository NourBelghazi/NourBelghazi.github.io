// Replacements for desktop features that do not exist in a browser.
#pragma once

#include "ofMain.h"

namespace web
{
  // Opens the file chooser. The choice arrives later, through Application::openFromWeb.
  void askForFile(bool is_model);
  void download(const std::string & path);
  // Downloads all the files of a folder as one zip archive.
  void downloadFolder(const std::string & folder);
  // WebGL cannot read depth back: the value goes through a color texture.
  float readDepth(GLuint depth_texture, int x, int y);
  // WebGL cannot filter or reduce RGB32F textures: stores the image as RGBA16F with mipmaps.
  void uploadEnvironment(ofFloatImage & image);
  // Draws a mesh of lines without the thick line shader of openFrameworks, which needs extra vertex data.
  void drawLines(const ofVboMesh & lines);
}
