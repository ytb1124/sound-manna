# Sound Manna (소리와 만나)

Live site: [soundmanna.site](https://soundmanna.site) · [한국어 README](README.ko.md)

Sound Manna is a web app for people who listen to music through cochlear implants. I wanted to know how these listeners can find out what helps them take part in music, so the app lets them take a song apart instrument by instrument and notice which cues they can follow.

I planned the project, designed the listening questions, and built the app. It is a team project with Hyunmin Lee, Kihwa Song, and Hanseol Lee.

## What's in it

- Setup: listeners first set a comfortable volume and left-right balance, then go through a few short calibration steps.
- Manna Ensemble Room: the first song, "Happy Birthday to You," was recorded as separate piano, cajón, trumpet, and bass tracks. Listeners can loop a phrase, solo one instrument, mute others, or bring instruments in one at a time while the phrase repeats.
- Cue questions: listeners hear two versions of a sound and describe the difference in their own words. There are no right answers.
- My Listening Cues: their answers are collected into a personal report they can come back to.

The site works in Korean and English. Listeners don't sign up, and their settings and answers stay in their own browser (localStorage). The only server piece is a Supabase table the team uses to edit the Korean on-screen text.

## Status

This is a working prototype.

- The first song uses real recordings. The bass octave helper track is temporary: it is the bass recording shifted up an octave, since there is no separate take.
- Songs 2 ("Nemo's Dream": vocals, piano, electric guitar, bass, drums) and 3 ("Toward the Morning": lead vocals, backing vocals, keyboard, bass, drums) also use real recordings. Each song has its own instruments, and a song is downloaded only when you open its room. The comparison clips in the cue questions still use pink noise.
- Testing with cochlear implant users has not happened yet. Latency on real phones, Bluetooth, and direct streaming to implant processors has not been measured.

## Run it

You need Node.js 20 or later.

```bash
npm install
npm run dev
```

Open <http://localhost:5173> and press **Turn on sound** on the first screen. Browsers block audio until the user does something on the page.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Type check (`tsc -b`) and production build in `dist/` |
| `npm run preview` | Preview the production build |
| `npx tsc -b` | Type check only |

Pushing to `main` builds and deploys the site to GitHub Pages through [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). The build uses relative paths and a hash router (`#/room/hbd`), so it works under any sub-path without server configuration.

## Where things are

```
src/
  audio/       Audio engine, placeholder pink noise, RMS and onset timeline, cue clips
  config/      Song settings (stem paths, tempo, sections) and cue question sets
  store/       localStorage data, report rules, export
  components/  Shared UI, instrument illustrations, visualizations
  screens/     One folder per screen
```

The full developer notes, including the audio graph, the admin text editor, how to swap placeholder stems for real recordings, design assumptions, and open decisions, are in [README.ko.md](README.ko.md) (Korean). [CHECKLIST.md](CHECKLIST.md) tracks which parts of the team's spec are implemented.
