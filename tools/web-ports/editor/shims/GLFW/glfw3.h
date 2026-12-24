// The few GLFW functions the editor calls directly, implemented with browser features (web.cpp).
#pragma once

struct GLFWwindow;
struct GLFWcursor;

enum {
  GLFW_PRESS = 1,
  GLFW_DONT_CARE = -1,
  GLFW_KEY_LEFT_SHIFT = 340, GLFW_KEY_LEFT_CONTROL, GLFW_KEY_LEFT_ALT, GLFW_KEY_LEFT_SUPER,
  GLFW_KEY_RIGHT_SHIFT, GLFW_KEY_RIGHT_CONTROL, GLFW_KEY_RIGHT_ALT, GLFW_KEY_RIGHT_SUPER,
  GLFW_ARROW_CURSOR = 0x36001, GLFW_CROSSHAIR_CURSOR = 0x36003, GLFW_POINTING_HAND_CURSOR,
  GLFW_RESIZE_NWSE_CURSOR = 0x36007, GLFW_RESIZE_ALL_CURSOR = 0x36009, GLFW_NOT_ALLOWED_CURSOR
};

int glfwGetKey(GLFWwindow * window, int key);
GLFWcursor * glfwCreateStandardCursor(int shape);
void glfwSetCursor(GLFWwindow * window, GLFWcursor * cursor);
inline void glfwSetWindowSizeLimits(GLFWwindow *, int, int, int, int) {}
