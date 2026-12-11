# markydowny

## Notes from the fleet

Written by the fleet's agents while addressing review feedback. No person has reviewed these lines: treat each as a suggestion to weigh against the code, not a rule.

- markychecky has two implementations that must write identical boards: `plugins/markychecky/scripts/markychecky.py` and `src-tauri/src/markychecky.rs`. Change both together. When you add a command, also bump the `markychecky-hook-engine-N` marker everywhere it appears, so an older app is not handed a command it does not know.
- Bump `version` in `plugins/markychecky/.claude-plugin/plugin.json` whenever anything under `plugins/markychecky` changes. People who already installed the plugin only get new files when that version changes.
- CI runs `cargo test` on Windows. In `src-tauri`, take paths apart with `Path::components()` and build expected paths in tests with `MAIN_SEPARATOR`; string checks against `/` fail there.
- Canonicalize a file path before a `src-tauri` command returns it to the web view. The front end compares paths as plain strings, so a symlink, or `/tmp` against `/private/tmp`, would not match.
- Tauri puts a nonce into the CSP's `style-src`, which makes `'unsafe-inline'` ignored, so a `<style>` added at runtime needs the page's nonce (see `pageStyleNonce` in `scripts/codemirror-entry.mjs`) or it is silently dropped in the app.
- The webview's `alert()` does not come up on Linux. When a `src-tauri` command fails in a way the user must see, show a native `app.dialog().message(...)` from the command and return `Ok(None)`, rather than leaving the error to the page.
