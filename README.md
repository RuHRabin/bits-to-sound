<div align="center">

<img src="assets/og.png" alt="Bits to Sound: how a machine makes music out of 0s and 1s" width="100%">

# Bits to Sound

**How a machine makes music out of 0s and 1s.**

An interactive tour of sound, from the physics of a pressure wave to the computer science of sampling, all the way to a song composed live in your browser.

[**Live demo**](https://ruhrabin.github.io/bits-to-sound/) · [Report a bug](https://github.com/RuHRabin/bits-to-sound/issues) · [Follow on X](https://x.com/RuHRabin)

![License: MIT](https://img.shields.io/badge/license-MIT-f6821f)
![Dependencies: 0](https://img.shields.io/badge/dependencies-0-171717)
![Web Audio API](https://img.shields.io/badge/Web%20Audio-API-ff4d6d)

</div>

---

## What it is

Every sound a computer makes is a list of numbers, and every number is a row of bits. This project lets you see, hear and play with every step of that journey. Nothing on the page is a recording: every sound is calculated in the browser, and every picture is drawn from those same numbers.

The tour has three parts.

### Part I · Physics: sound is moving air

| Section | Try this | The science |
|---|---|---|
| **Air** | Change the pitch and volume and watch 900 air molecules | Sound is a longitudinal pressure wave. Molecules only rock in place while the pressure travels. `λ = v ÷ f` with `v ≈ 343 m/s` |
| **Hearing test** | Sweep from 1 kHz to 20 kHz and stop when it vanishes | The usual human range is 20 Hz to 20 kHz, and the top end falls with age |
| **Interference** | Play two close notes, then win the tuning game by ear | Waves add (superposition). Two tones make beats at `\|f₁ − f₂\|` per second |

### Part II · Computer science: turning air into numbers

| Section | Try this | The science |
|---|---|---|
| **Signal chain** | Hover over each step | Air → microphone → ADC → bits → DAC → speaker → air |
| **Bit** | Flip one bit; hold to flip it 440 times a second | A 1-bit signal moves a speaker cone in or out. Flipping fast makes a square-wave note |
| **Number** | Toggle 16 bits; hold a number; fire random numbers | One sample is one position. A constant is silence; random values are white noise |
| **Sampling** | Push a tone past half the sample rate | Nyquist–Shannon: you need `fs > 2f`. Above that, aliasing plays `\|f − k·fs\|` instead. The rebuilt wave uses real sinc interpolation |
| **Bit depth** | Drop from 16 bits to 1 and listen | Quantisation noise. `SNR ≈ 6.02·N + 1.76 dB` |
| **File size** | Pick rate, depth, channels and minutes | `bytes = fs × bits ÷ 8 × channels × seconds` |
| **Synthesis** | Change the pitch, point at single samples | `sample[n] = round(sin(2π·f·n ÷ 44100) × 32767)`, calculated by hand in JavaScript |
| **Timbre** | Morph sine → triangle → saw → square | Fourier series: any repeating wave is a sum of sines. Live overtone analysis with a DFT |

### Part III · Music

| Section | Try this | The science |
|---|---|---|
| **Composition** | Play, change mood, click or press `A`–`K` to add notes | Rules (key, chord progression, melody, bass, drums) turn waves into music. The landscape is live FFT data |

## Screenshots

<img src="assets/screens/hero.png" alt="Hero with the live bit tape" width="100%">
<img src="assets/screens/air.png" alt="Air molecules moved by a sound wave" width="100%">
<img src="assets/screens/sampling.png" alt="Aliasing in the light theme" width="100%">
<img src="assets/screens/light.png" alt="Bit depth and quantisation" width="100%">
<img src="assets/screens/song.png" alt="The live sound landscape" width="100%">

## Features

- **Draw a sound.** The waveform you draw is quantised to 16 bits and looped as audio.
- **Real bits, live.** The bit tape reads the actual output through an `AnalyserNode`, one column per sample.
- **Sound computed by hand.** Many experiments fill audio buffers sample by sample in JavaScript, using the formulas shown on the page.
- **Physics you can see.** Particle simulation of a pressure wave, interference envelopes with a 20 ms zoom lens, and sinc reconstruction for aliasing.
- **Games and experiments.** A hearing-range sweep and an ear-tuning challenge.
- **A rule-based composer** with four moods, all synthesized from oscillators and noise.
- **Light, dark and system themes**, remembered between visits.
- **No dependencies and no build step.** Plain HTML, CSS and JavaScript. Fonts are self-hosted, and every icon is a PNG or ICO (no SVG).
- **Accessible.** Keyboard support, visible focus, and reduced-motion support.

## Run it locally

No install needed:

```bash
git clone https://github.com/RuHRabin/bits-to-sound.git
cd bits-to-sound
npx serve .            # or: python3 -m http.server 8000
```

Then open the address it prints. Opening `index.html` straight from disk also works.

## Deploy to GitHub Pages

1. Push this folder to a repository named `bits-to-sound`.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then pick `main` and `/ (root)`.
4. After about a minute the site is live at `https://ruhrabin.github.io/bits-to-sound/`.

If you use another name or domain, update the `og:image`, `og:url` and `twitter:image` tags in `index.html` so link previews work.

## Project structure

```
bits-to-sound/
├── index.html                page structure and copy
├── assets/
│   ├── style.css             design tokens, themes and layout
│   ├── app.js                audio engine, experiments, composer and drawing
│   ├── favicon.ico           16, 32, 48 and 64 px
│   ├── og.png                social preview image (1200 × 630)
│   ├── icons/                logo, GitHub, X and theme icons, touch icons (PNG)
│   ├── screens/              README screenshots
│   └── fonts/                Geist and Geist Mono (SIL OFL 1.1)
├── LICENSE
└── README.md
```

## How it works

- **Audio graph.** Every source goes into one gain node, then an `AnalyserNode`, then a compressor, then the speakers. The analyser feeds the bit tapes and the landscape.
- **Hand-made samples.** `makeLoop()` creates an `AudioBuffer` and fills it with `round(f(phase) × 32767) / 32767`, so what you hear has exactly the 16-bit values you see.
- **Aliasing.** The page samples the tone at the chosen rate, rebuilds it with the Whittaker–Shannon (sinc) formula, and plays the alias frequency an ideal converter would output.
- **Bit depth.** A plucked arpeggio is rounded to N bits sample by sample and looped, so the quantisation noise is real.
- **Composer.** A seeded random generator (mulberry32) picks a key and progression. The melody is a random walk over scale degrees that snaps to chord tones on strong beats, with a returning two-bar motif. Notes are scheduled ahead with a look-ahead timer.
- **Drawing.** Every figure is a `<canvas>` sized to its box at device pixel ratio and redrawn only while on screen (`IntersectionObserver`).

## Browser support

Recent Chrome, Edge, Firefox and Safari, on desktop and mobile. Browsers only start audio after a tap or click, so every sound starts from one. Results of the hearing test depend on your speakers or headphones as well as your ears.

## License

[MIT](LICENSE) © 2026 [RuHRabin](https://github.com/RuHRabin). The Geist fonts are © Vercel under the [SIL Open Font License](assets/fonts/OFL.txt).
