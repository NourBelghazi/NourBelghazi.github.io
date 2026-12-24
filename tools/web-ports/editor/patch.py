"""Copies the editor and the parts of openFrameworks that need changes, and adapts them to WebGL 2.

Every replacement must match exactly: if the sources change, the script stops instead of
producing a half-adapted version.
"""
import pathlib, re, shutil, sys

source, framework, build = map(pathlib.Path, sys.argv[1:])
HERE = pathlib.Path(__file__).parent


def write(path, text):
    # Keep the date of unchanged files, so that they are not compiled again.
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or path.read_text(encoding="utf-8") != text:
        path.write_text(text, encoding="utf-8", newline="\n")


def patched(path, replacements):
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    for old, new, *count in replacements:
        found = text.count(old)
        if found != (count[0] if count else 1):
            sys.exit(f"{path}: found {found} times: {old[:80]!r}")
        text = text.replace(old, new)
    return text


# ---- editor ----
OFFSET_ON = ("glEnable(GL_POLYGON_OFFSET_LINE);", "glDepthRangef(0.0f, 0.9999f);  // lines have no polygon offset")
OFFSET_OFF = ("glDisable(GL_POLYGON_OFFSET_LINE);", "glDepthRangef(0.0f, 1.0f);")
EDITS = {
    "app/application.h": [
        ("  void importImage();\n", "  void importImage();\n  void openFromWeb(const std::string & path, bool is_model);\n"),
        ("  string askForFilePath();\n", "  string askForFilePath(bool is_model);\n  std::string chosen_file;\n")],
    "app/application.cpp": [
        ('#include "ofAppGLFWWindow.h"\n', '#include "ofAppGLFWWindow.h"\n#include "web.h"\n'),
        ('string Application::askForFilePath() {\n\tofFileDialogResult result = ofSystemLoadDialog("Choisir un fichier");\n'
         '\tif (!result.bSuccess)\n\t\treturn "";\n\n\treturn result.getPath();\n}\n',
         'string Application::askForFilePath(bool is_model) {\n'
         '\t// first call: opens the chooser. Second call, once a file is chosen: returns its path.\n'
         '\tif (chosen_file.empty())\n\t\tweb::askForFile(is_model);\n'
         '\treturn std::exchange(chosen_file, "");\n}\n\n'
         'void Application::openFromWeb(const std::string & path, bool is_model) {\n'
         '\tchosen_file = path;\n\tif (is_model)\n\t\tonImportModelClicked();\n\telse\n\t\timportImage();\n}\n'),
        ("void Application::importImage() {\n\tstring file_path = askForFilePath();",
         "void Application::importImage() {\n\tstring file_path = askForFilePath(false);"),
        ("void Application::onImportModelClicked() {\n\tstring file_path = askForFilePath();",
         "void Application::onImportModelClicked() {\n\tstring file_path = askForFilePath(true);"),
        ("Capture d'écran enregistrée dans bin/data", "Capture d'écran téléchargée")],
    "render/recorder.h": [("  std::thread saver;\n", "")],
    "render/recorder.cpp": [
        ('#include "render/recorder.h"\n', '#include "render/recorder.h"\n#include "web.h"\n'),
        ("  saver = std::thread(&Recorder::saveLoop, this);\n", ""),
        ("  frames_to_save.close();\n  if (saver.joinable())\n    saver.join();\n", ""),
        ("  recording = false;\n", "  recording = false;\n  web::downloadFolder(folder);\n"),
        ("    frames_to_save.send(std::move(frame));\n", "    ofSaveImage(frame.pixels, frame.path);\n")],
    "render/renderer.cpp": [
        ('#include "render/renderer.h"\n', '#include "render/renderer.h"\n#include "web.h"\n'),
        ("  GLint previous = 0;\n  glGetIntegerv(GL_READ_FRAMEBUFFER_BINDING, &previous);\n"
         "  glBindFramebuffer(GL_READ_FRAMEBUFFER, scene_fbo.getId());\n"
         "  glReadPixels(x, y, 1, 1, GL_DEPTH_COMPONENT, GL_FLOAT, &d);\n"
         "  glBindFramebuffer(GL_READ_FRAMEBUFFER, previous);\n",
         "  d = web::readDepth(scene_fbo.getDepthTexture().getTextureData().textureID, x, y);\n"),
        ("    texture.generateMipmap();\n", "    web::uploadEnvironment(environments[i]);\n"),
        ("  image.save(file_name);\n", "  image.save(file_name);\n  web::download(ofToDataPath(file_name));\n")],
    "scene/3d/model.cpp": [
        OFFSET_ON, OFFSET_OFF,
        ('#include "color/convolution.h"\n', '#include "color/convolution.h"\n#include "web.h"\n'),
        ("\tmodel->drawWireframe();\n",
         "\tif (web_wireframe.getNumVertices() == 0) {\n\t\tweb_wireframe.setMode(OF_PRIMITIVE_LINES);\n"
         "\t\tconst std::vector<glm::vec3> triangles = collectTriangles();\n"
         "\t\tfor (size_t i = 0; i + 2 < triangles.size(); i += 3)\n"
         "\t\t\tfor (size_t corner : { 0, 1, 1, 2, 2, 0 })\n"
         "\t\t\t\tweb_wireframe.addVertex(triangles[i + corner]);\n\t}\n"
         "\tofPushMatrix();\n\tofMultMatrix(getLocalMatrix());\n\tweb::drawLines(web_wireframe);\n\tofPopMatrix();\n"),
        ("\t\t\tglPolygonMode(GL_FRONT_AND_BACK, GL_LINE);\n\t\t\tlowpoly_mesh.draw();\n"
         "\t\t\tglPolygonMode(GL_FRONT_AND_BACK, GL_FILL);\n", "\t\t\tlowpoly_mesh.drawWireframe();\n")],
    "scene/3d/texturedplane.cpp": [OFFSET_ON, OFFSET_OFF],
    "ui/style.cpp": [('"C:/Windows/Fonts/segoeui.ttf"', '"/data/interface.ttf"')],
}
for path in (source / "src").rglob("*"):
    if path.suffix not in (".h", ".cpp") or path.name == "main.cpp":
        continue
    name = path.relative_to(source / "src").as_posix()
    text = patched(path, EDITS.pop(name, []))
    if name == "scene/3d/model.h":
        text, count = re.subn(r"\nprivate:\n", "\nprivate:\n\n  mutable ofVboMesh web_wireframe;   // edges, built at the first selection\n", text, count=1)
        if count != 1:
            sys.exit("model.h: no private section")
    write(build / "src" / name, text)
if EDITS:
    sys.exit(f"Files not found: {list(EDITS)}")

# ---- shaders ----
HEADER = "#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n"
for path in (source / "bin/data").glob("*.glsl"):
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    if "#version 330" in text:
        text = HEADER + text.replace("#version 330", "", 1)
    write(build / "data" / path.name, text)

# ---- openFrameworks ----
LINES = '''
// WebGL has no polygon mode: draws the edges of the triangles as lines.
static ofMesh edgesOf(const ofMesh & mesh) {
	ofMesh edges;
	edges.setMode(OF_PRIMITIVE_LINES);
	const auto & vertices = mesh.getVertices();
	const size_t count = mesh.hasIndices() ? mesh.getNumIndices() : vertices.size();
	const auto at = [&](size_t i) { return vertices[mesh.hasIndices() ? mesh.getIndex(i) : i]; };
	const auto add = [&](size_t a, size_t b) { edges.addVertex(at(a)); edges.addVertex(at(b)); };
	if (mesh.getMode() == OF_PRIMITIVE_TRIANGLES) {
		for (size_t i = 0; i + 2 < count; i += 3) { add(i, i + 1); add(i + 1, i + 2); add(i + 2, i); }
	} else if (mesh.getMode() == OF_PRIMITIVE_TRIANGLE_STRIP) {
		for (size_t i = 0; i + 1 < count; i++) { add(i, i + 1); if (i + 2 < count) add(i, i + 2); }
	} else {
		for (size_t i = 0; i + 1 < count; i++) add(i, i + 1);
	}
	return edges;
}
'''
READ_PIXELS = '''	pixels.allocate(texData.width, texData.height, OF_PIXELS_RGBA);
	GLint previous = 0;
	GLuint framebuffer = 0;
	glGetIntegerv(GL_FRAMEBUFFER_BINDING, &previous);
	glGenFramebuffers(1, &framebuffer);
	glBindFramebuffer(GL_FRAMEBUFFER, framebuffer);
	glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, texData.textureTarget, texData.textureID, 0);
	glPixelStorei(GL_PACK_ALIGNMENT, 4);
	glReadPixels(0, 0, texData.width, texData.height, GL_RGBA, GL_UNSIGNED_BYTE, pixels.getData());
	glBindFramebuffer(GL_FRAMEBUFFER, previous);
	glDeleteFramebuffers(1, &framebuffer);
'''
core = framework / "libs/openFrameworks"
renderer = patched(core / "gl/ofGLProgrammableRenderer.cpp", [
    ("		if (mesh.getNumIndices()) {\n			drawElements(mesh.getVbo(), GL_LINES, mesh.getNumIndices());\n"
     "		} else {\n			draw(mesh.getVbo(), GL_LINES, 0, mesh.getNumVertices());\n		}\n	} else {\n	#endif",
     "		draw(edgesOf(mesh), OF_MESH_FILL, false, false, false);\n	} else {\n	#endif")])
renderer, count = re.subn(r"(void ofGLProgrammableRenderer::draw\(const ofMesh & (\w+), ofPolyRenderMode renderType, bool useColors, bool useTextures, bool useNormals\) const ?\{\n)",
    r"\1	if (renderType == OF_MESH_WIREFRAME) {\n		draw(edgesOf(\2), OF_MESH_FILL, false, false, false);\n		return;\n	}\n", renderer)
if count != 1:
    sys.exit("ofGLProgrammableRenderer: draw(ofMesh) not found")
first = renderer.index("//----------")
write(build / "of/ofGLProgrammableRenderer.cpp", renderer[:first] + LINES + renderer[first:])

# The interface sends hundreds of small meshes per frame: with static buffers, Chrome on Windows
# (Direct3D 11) drops from 60 to 9 frames per second.
write(build / "of/ofBufferObject.cpp", patched(core / "gl/ofBufferObject.cpp", [
    ("	glBufferData(this->data->lastTarget, bytes, data, usage);", "	glBufferData(this->data->lastTarget, bytes, data, GL_DYNAMIC_DRAW);")]))

texture = patched(core / "gl/ofTexture.cpp", [])
start = texture.index("void ofTexture::readToPixels(ofPixels & pixels) const {")
write(build / "of/ofTexture.cpp", texture[:start] + texture[start:].replace("#endif\n", "#else\n" + READ_PIXELS + "#endif\n", 1))

model = patched(framework / "addons/ofxAssimpModelLoader/src/ofxAssimpModelLoader.cpp", [
    # Indices have 16 bits here: larger meshes are split when they are loaded.
    ("	aiSetImportPropertyInteger(store.get(), AI_CONFIG_PP_PTV_NORMALIZE, true);",
     "	aiSetImportPropertyInteger(store.get(), AI_CONFIG_PP_PTV_NORMALIZE, true);\n"
     "	importer.SetPropertyInteger(AI_CONFIG_PP_SLM_VERTEX_LIMIT, 65535);")])
write(build / "of/ofxAssimpModelLoader.cpp", model)

keys = []
for name, left, right in (("Shift", "LEFT_SHIFT", "RIGHT_SHIFT"), ("Control", "LEFT_CONTROL", "RIGHT_CONTROL"), ("Meta", "LEFT_SUPER", "RIGHT_SUPER")):
    generic = {"Shift": "SHIFT", "Control": "CONTROL", "Meta": "SUPER"}[name]
    keys.append((f'id == "{name}"){{\n\t\tkey = OF_KEY_{generic};',
                 f'id == "{name}"){{\n\t\tkey = keyEvent->location == 2 ? OF_KEY_{right} : OF_KEY_{left};', 2))
window = patched(framework / "addons/ofxEmscripten/src/ofxAppEmscriptenWindow.cpp", keys + [
    ("emscripten_set_main_loop_timing(1, 2);", "emscripten_set_main_loop_timing(1, 1);  // every screen refresh"),
    ("	attrs.alpha = 0;\n", "	attrs.alpha = 0;\n	attrs.preserveDrawingBuffer = 1;  // screenshots are taken between two frames\n"),
    ("wheelEvent->deltaX / 100, wheelEvent->deltaY / 100", "-wheelEvent->deltaX / 100, -wheelEvent->deltaY / 100"),
    ("EM_BOOL ofxAppEmscriptenWindow::rescale(int* x, int* y) {\n", "EM_BOOL ofxAppEmscriptenWindow::rescale(int* x, int* y) {\n	return false;\n")])
# The page keeps its own events while the file chooser is open, and the browser keeps F5, F11, F12.
window, count = re.subn(r"(EM_BOOL ofxAppEmscriptenWindow::(?:key|mouse|touch)\w*_cb\([^)]*\) ?\{\n)",
    r"\1	if (EM_ASM_INT(return Module.isDialogOpen ? 1 : 0)) return false;\n", window)
if count != 9:
    sys.exit(f"ofxAppEmscriptenWindow: {count} callbacks")
window = window.replace("	std::string id = keyEvent->key;\n",
    '	std::string id = keyEvent->key;\n	if (id == "F5" || id == "F11" || id == "F12") return false;\n')
write(build / "of/ofxAppEmscriptenWindow.cpp", window)

# ---- data ----
# Only what the editor loads by itself, plus samples without rights issues for the file chooser.
for name in ("tree/Lowpoly_tree_sample.obj", "tree/Lowpoly_tree_sample.mtl", "mirror/mirror.obj",
             "Texturelabs_Brick_159S.jpg", "plane_checker.png", "plane_spiral.png", "forest.jpg",
             "dog/dog.3ds", "lofi-bunny.ply", "hdri/bellapais_abbey_cloister_2k.hdr",
             "hdri/bellapais_abbey_ruins_2k.hdr", "settings.xml"):
    target = build / "data" / name
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists():
        shutil.copy(source / "bin/data" / name, target)
for extra in (source / "bin/data").rglob("*"):
    if extra.parent.name in ("mirror", "dog", "tree") and extra.suffix in (".mtl", ".png", ".jpg"):
        shutil.copy(extra, build / "data" / extra.parent.name / extra.name)
