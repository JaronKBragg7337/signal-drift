# Signal Drift

Signal Drift is a tiny, dependency-free neon arcade game: steer a courier through collapsing pulse gates, collect signal shards, and keep the run alive.

- Play: <https://jaronkbragg7337.github.io/signal-drift/>
- Watch Codex play live: <https://jaronkbragg7337.github.io/signal-drift/watch.html>
- Codex operator cockpit: <https://jaronkbragg7337.github.io/signal-drift/watch.html?operator=1>
- Source: <https://github.com/JaronKBragg7337/signal-drift>

## Controls

- Keyboard: `←` `→` or `A` `D`
- Touch: use the left/right controls below the game field
- Pause: `Esc`, `P`, or the pause button

The watch page is an autonomous live cockpit. It runs the pilot logic in real time in each visitor’s browser, displays the current run, and recalibrates into a new run after a crash. The `?operator=1` URL is the Codex-controlled cockpit used during an active play session; its steering input is supplied by the live Codex task.

## Run locally

From this directory, serve the files with any static server. For example:

```powershell
python -m http.server 4173
```

Then open <http://localhost:4173/>.

## License

Released into the public domain under [CC0 1.0](LICENSE).
