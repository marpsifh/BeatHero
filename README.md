# Beat Viewer

Plays your songs with your own videos and photos, cut on the beat, and exports the result as an MP4.

The whole app is one file that runs in the browser. Your songs, clips and work stay on your computer.

## Use it

1. Download [`viewer.html`](viewer.html) (the **Download raw file** button on its page).
2. Open it in Chrome.
3. Add a folder of songs and a folder of clips in the Library, and press play.

**Help** in the top right corner has a guided tour, an explanation of every part, and *What's new* with the version you have.

## What it does

- Finds the tempo and beats of a song automatically; you can correct them in the song editor.
- Hit patterns, clip lengths, looks, transitions and video speeds painted over bars or beats.
- Cues: messages, flashes, zooms, freezes, pictures, pinned clips and more.
- Beat marks inside clips, so that their moments land on the song's beats.
- A beat bar, countdown, backgrounds, logo and song titles.
- MP4 export of a song, a part of it, or several in a row.
- Backup of all your work in one file, by hand or automatically.

## Change it

`viewer.html` is built from `src/`; do not edit it by hand. With Node 22 or newer:

```
node build.js        # rebuilds viewer.html
node test/run.js     # checks the built app in a hidden Chrome
```

There is nothing to install. [`src/README.md`](src/README.md) explains how the source is laid out.
