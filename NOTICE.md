# Piano v0 dependencies

The Exercise view uses the SVG renderer from [abcjs 6.7.3](https://github.com/paulrosen/abcjs), bundled locally from src/api/abc_tunebook_svg.js. See the [MIT license](ui/vendor/abcjs-LICENSE.md).

The sampled instrument uses Alexander Holm's Salamander Grand Piano V3, available under [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/). See the [instrument and license](https://github.com/sfzinstruments/SalamanderGrandPiano) and [Tone Piano's MP3 distribution](https://github.com/tambien/Piano). Piano uses the 16 attack velocity layers and pitch shifts neighboring notes. Live playback preserves the stereo samples, trims each lead-in and applies gain and release envelopes in the native sampler. The take renderer mixes to mono. No Tone JS executable code is bundled. The downloaded archive SHA-256 is checked by build.sh.

The bundle invokes separately installed Node 22.23.5 (Node license including MIT and component notices), Codex CLI 0.177.3 (Apache 2.0), FFmpeg and FFprobe 9.0.2 (local GPL build with libx264), and macOS system frameworks and voices. The [Node notices](https://github.com/nodejs/node/blob/main/LICENSE), [Codex license](https://github.com/openai/codex/blob/main/LICENSE), and [FFmpeg licensing](https://ffmpeg.org/legal.html) cover those components. Piano does not redistribute those executables or the user's book.
