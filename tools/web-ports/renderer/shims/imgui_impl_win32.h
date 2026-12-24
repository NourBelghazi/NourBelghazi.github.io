// Same functions as the Win32 backend of ImGui, implemented with browser events (platform.cpp).
#pragma once
bool ImGui_ImplWin32_Init(void* window);
void ImGui_ImplWin32_Shutdown();
void ImGui_ImplWin32_NewFrame();
float ImGui_ImplWin32_GetDpiScaleForHwnd(void* window);
