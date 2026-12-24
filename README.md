# Interactive 3D portfolio

A 3D room in the browser where each object opens one of my projects.

**[Enter the room](https://nourbelghazi.github.io/)**

[![The room: a cat, a hard hat, game boxes and an old computer](docs/room.jpg)](https://nourbelghazi.github.io/)

## What's inside

- A room to explore by turning around, built with Three.js
- Four animated characters, three of them with dialogue and subtitles
- Four projects that run online:

| Project | Original | Web version |
|---|---|---|
| [Real-Time 3D Renderer](https://nourbelghazi.github.io/games/renderer/index.html) | [C++20, DirectX 12](https://github.com/NourBelghazi/normal-mapping-renderer) | WebAssembly, WebGL 2 |
| [Real-Time 3D Editor](https://nourbelghazi.github.io/games/editor/index.html) | [C++, OpenGL](https://github.com/NourBelghazi/Ray_Tracer) | WebAssembly |
| [Pac-Man](https://nourbelghazi.github.io/games/pacman/index.html) | [Java, Swing](https://github.com/NourBelghazi/PacMan) | TeaVM |
| [Chrome Dinosaur](https://nourbelghazi.github.io/games/dino/index.html) | [Java, Swing](https://github.com/NourBelghazi/ChromeDinosaur) | TeaVM |

## Run it locally

The site is static, with no build step. From the root of the repository:

```bash
python -m http.server 8000
```

Then open http://localhost:8000.

## Credits

The 3D models come from Sketchfab. Authors and licenses are listed in the project cards on the site
and in the `license.txt` file of each model folder.
