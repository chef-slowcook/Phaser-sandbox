# Phaser Sandbox

A top-down Phaser 4 sandbox built with Vite. The game streams a destructible wall field to the right, lets you move freely, and gives you a small weapon lab for experimenting with bullets, grenades, wall damage, debris, and score popups.

## Features

- Destructible wall stream with chunk-based terrain generation
- Camera that follows your progress as you push right through the level
- Multiple bullet weapons with different fire rates, spread, and impact behavior
- Multiple explosive weapons with timed, impact, and manual sticky detonation modes
- Score system with combo windows and stacked popup feedback
- HUD that explains controls and shows the currently selected weapon slots
- No external art or audio assets required — built entirely from Phaser primitives and generated geometry

## Requirements

- Node.js 18+ recommended
- npm

## Run Locally

1. Install dependencies.

```bash
npm install
```

2. Start the development server.

```bash
npm run dev
```

3. Open the local Vite URL shown in the terminal, usually `http://localhost:5173`.

## Build For Production

```bash
npm run build
```

## Preview The Production Build

```bash
npm run preview
```

## Docker

The project ships with a multi-stage Dockerfile and Docker Compose profiles for both local dev and production preview.

### Development (hot-module reloading)

```bash
docker compose --profile dev up
```

Vite is available at `http://localhost:5173`.

### Production preview (nginx)

```bash
docker compose --profile prod up
```

The built game is served at `http://localhost:8080`.

## CI/CD

GitHub Actions runs automatically on every push and pull request to `main`.

| Job | Trigger | What it does |
|-----|---------|--------------|
| Build | push / PR | Installs deps and runs `npm run build` to verify the app compiles |
| Docker | push to `main` only | Builds the production Docker image and pushes it to `ghcr.io/<owner>/<repo>` |

Images are tagged with the short commit SHA and `latest`. No secrets beyond the built-in `GITHUB_TOKEN` are required.

## How To Play

The goal is to keep moving right, break through the wall stream, and build score through repeated destruction.

| Input | Action |
|-------|--------|
| `WASD` / Arrow keys | Move |
| Left click | Fire selected bullet weapon |
| Right click | Fire selected explosive weapon |
| Mouse wheel | Cycle weapon in the active slot |
| Middle click | Set move target; swap active weapon slot |
| `Space` | Toggle auto-walk right |
| `G` | Throw explosive |
| `L` | Restart |

**Tips**

- The camera only advances after you cross the mid-screen trigger, so you can reposition before pushing forward.
- Score popups stack within a combo window — chain wall breaks quickly for a multiplier.
- Each weapon slot is cycled independently. Middle click swaps which slot the wheel controls.

## Project Structure

```
index.html
package.json
Dockerfile
nginx.conf
docker-compose.yml
src/
  main.js
  style.css
  game/
    MainScene.js   — scene wiring, HUD, input setup, game loop
    combat.js      — firing, grenades, explosions, player blast physics
    constants.js   — all tunable values in one place
    debris.js      — post-explosion debris lifetime and physics
    score.js       — scoring, combo system, stacked popups
    utils.js       — shared helpers
    weapons.js     — weapon definitions and selection state
    world.js       — wall chunk streaming, camera follow
```

## Tech Stack

- [Phaser 4](https://phaser.io)
- [Vite 5](https://vitejs.dev)
- JavaScript ES modules
- nginx (production container)
- Docker + Docker Compose
- GitHub Actions

## Design Notes

- Single-scene arcade loop with streamed world chunks — no fixed map.
- Collision, projectiles, grenades, debris, and scoring live in separate modules so `MainScene.js` stays readable.
- All visual elements are Phaser primitives; zero external art assets are required.
- HUD stays minimal so the play state remains the visual focus.

## Portfolio Notes

This project demonstrates:

- Core game loop design with physics-driven interactions
- Keyboard, mouse button, and scroll wheel input handling
- Destructible environment built from chunked physics bodies
- Modular code organization across a multi-file game module tree
- Real-time feedback: camera, score popups, HUD, debris, and camera shake
- Containerized build pipeline with staged Docker images and automated CI/CD

## Browser Support

Any modern browser with ES module and Canvas/WebGL support.

## License

No license specified yet.
