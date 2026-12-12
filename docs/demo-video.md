# Backup demo video (static slideshow)

`docs/demo-evidence/backup-demo.mp4` is a **27.4 s silent slideshow** built from
the ten real screenshots in `docs/demo-evidence/2026-12-12/`. It is the
last-resort fallback if the laptop cannot run the live demo.

It is **not** a recording of a rehearsal, it has **no narration**, and it does
not prove that a rehearsal happened. The narrated, full-length backup
(`backup-3min.mp4`) still has to be recorded by a human; see the checklist at the
end.

## File facts

| Property | Value |
| --- | --- |
| Path | `docs/demo-evidence/backup-demo.mp4` |
| Duration | 27.400 s |
| Size | 2,731,993 bytes (2.6 MiB) |
| Video | H.264 High, 1920×1080, yuv420p, 30 fps, no audio |
| Bitrate | 797,662 bit/s |
| Faststart | `moov` at byte 36, `mdat` at byte 10,661 |
| SHA-256 | `413433b46c0f138aac3f174b6e799e5d4128858280c51095541bfabdb03a201d` |

`ffprobe` output at the time of writing:

```text
codec_name=h264
profile=High
width=1920
height=1080
pix_fmt=yuv420p
r_frame_rate=30/1
avg_frame_rate=30/1
duration=27.400000
size=2731993
bit_rate=797662
```

## Scene order and captions

Every screen carries the top strip **"ECRAN DE REZERVĂ · FĂRĂ NARATOR"** and a
bottom caption. The slideshow never pretends to be a live demo.

| Clock | Screenshot | Headline | Subline |
| --- | --- | --- | --- |
| 0:00.0–0:02.4 | — (title card) | Quorum — demo de rezervă | Capturi reale din 12 decembrie 2026 · fără narator |
| 0:02.4–0:04.9 | `00-home-signed-out.jpg` | 1/10 · Acasă, nesemnat | `/members` — banner demo, card de adunare |
| 0:04.9–0:07.4 | `01-home-signed-in.jpg` | 2/10 · Intrat ca „Ana Demo” | `/members` — sesiune de membru demonstrativ |
| 0:07.4–0:09.9 | `02-assembly.jpg` | 3/10 · Adunarea generală | `/members/assemblies/upfr-aga-2026` — agendă demonstrativă |
| 0:09.9–0:12.4 | `03-citation.jpg` | 4/10 · Punctul 1: citat și pagină | rezumat verificat · intenție privată · numărătoare anonimă |
| 0:12.4–0:14.9 | `04-proposals.jpg` | 5/10 · Propuneri | `/members/proposals` — o propunere deschisă |
| 0:14.9–0:17.4 | `05-proposal-detail.jpg` | 6/10 · Detaliu propunere | `/members/proposals/youtube-monitoring` — surse și prag |
| 0:17.4–0:19.9 | `06-earnings.jpg` | 7/10 · Câștiguri (ilustrative) | `/members/earnings` — estimare, nu sumă confirmată |
| 0:19.9–0:22.4 | `07-admin-overview.jpg` | 8/10 · Admin | `/admin` — operator local de dezvoltare |
| 0:22.4–0:24.9 | `08-admin-review.jpg` | 9/10 · Verificare umană | `/admin/review` — starea „Rezumat verificat” |
| 0:24.9–0:27.4 | `09-privacy.jpg` | 10/10 · Confidențialitate | `/members/privacy` — ce stocăm și ce nu facem |

Each screen is a 2.5 s still with a 0.3 s fade. The title card lasts 2.4 s.

## How to regenerate

The generator is committed at `docs/demo-evidence/build-backup-demo.sh`. It
needs only `ffmpeg` with libx264 and a DejaVu Sans font (fontconfig's
`fc-match`); it does not touch the network or the database.

```bash
cd <repo>
./docs/demo-evidence/build-backup-demo.sh
```

The script:

1. draws the title card with `ffmpeg`'s `color` source;
2. draws one 1920×1080 clip per screenshot (`scale` + `pad` to 16:9, top strip,
   caption bar, fades);
3. concatenates in filename order with the concat demuxer;
4. writes `docs/demo-evidence/backup-demo.mp4` with `+faststart` and no audio;
5. prints `ffprobe` facts and the new SHA-256.

Override fonts if `fc-match` finds nothing:

```bash
FONT=/path/to/DejaVuSans.ttf \
FONT_BOLD=/path/to/DejaVuSans-Bold.ttf \
  ./docs/demo-evidence/build-backup-demo.sh
```

After a rebuild, update the size and SHA-256 in this file. Verify with:

```bash
ffprobe -v error -select_streams v:0 \
  -show_entries stream=codec_name,profile,width,height,pix_fmt,r_frame_rate \
  -show_entries format=duration,size,bit_rate \
  -of default=noprint_wrappers=1 docs/demo-evidence/backup-demo.mp4

# moov must come before mdat for faststart
grep -abo -m1 'moov' docs/demo-evidence/backup-demo.mp4
grep -abo -m1 'mdat' docs/demo-evidence/backup-demo.mp4

sha256sum docs/demo-evidence/backup-demo.mp4
```

Expected: `h264`, `High`, `1920`, `1080`, `yuv420p`, `30/1`, duration
`27.400000`, size `2731993`.

## How to use it on stage

- Keep a copy on the desktop and on a USB stick, not only in the cloud.
- Play it from a local player; do not open the browser to play it.
- Start it only after a failed live start. Say **"ecran de rezervă"** before it
  plays.
- Let it run once. It has no narration, so the speaker keeps talking over it
  using the same beats as `docs/demo-runbook.md` §1.
- Do not loop it and do not present it as a live session or as the rehearsal
  recording.

If the narrated `backup-3min.mp4` exists, prefer it: it follows the real 3:00
script. This slideshow remains the fallback when audio is not usable.

## What this asset does and does not prove

- Proves: the ten screens existed on 2026-12-12 and can be shown without the
  server, network, database or a browser.
- Does not prove: a rehearsal happened, the click path works end to end, the
  timing fits 3:00, the hand-offs work, or anyone narrated the demo.

## Checklist — real rehearsal and narrated video (still external)

Screenshots and this slideshow are done. The following remain for a human, on
the demo laptop, with a timer and a reviewer.

### Rehearsal (two slots, `docs/demo-runbook.md` §7)

- [ ] Assign driver A, backup driver and narrator B (names, not TBD).
- [ ] Rehearsal 1: two full 3:00 runs on the integrated build, one offline.
- [ ] Rehearsal 2: two clean runs on the frozen build, under 3:00 each.
- [ ] Visible timer started at 0:00 and stopped at 3:00; reviewer calls 0:40,
      1:28, 2:32, 2:37.
- [ ] Both hand-offs (A→B at 1:28, B→A at 2:32) executed with the real clicker.
- [ ] The closing ask is said before 3:00; a run without the ask fails.
- [ ] Write `docs/demo-evidence/rehearsal-1.md` and `rehearsal-2.md`: date, who,
      both run times, what broke, what changed.
- [ ] Screenshot the timer from each rehearsal.
- [ ] Repeat the first three clicks with Wi-Fi off.

### Narrated backup video

- [ ] Record the full 3:00 run on the demo laptop (OBS/QuickTime), 1080p or
      720p, H.264/yuv420p, faststart if re-encoded.
- [ ] Use the narrator's real voice from `docs/demo-runbook.md` §1; no music.
- [ ] Keep the visible timer in frame, or burn in a timecode.
- [ ] Check audio levels and that the ask is audible.
- [ ] Confirm duration ≤ 3:00 and hand-offs land at 1:28 and 2:32.
- [ ] Save as `docs/demo-evidence/backup-3min.mp4`, record its SHA-256, and
      keep a copy on the desktop, a USB stick and the team drive.
- [ ] Watch the exported file once on the demo laptop, not only in the editor.
- [ ] Confirm the file says "demonstrativ" wherever the live demo does.
- [ ] Do not describe this slideshow as that recording.

### Still missing after EDI-28

- [ ] Phone screenshots at 390×844 (home, citation, earnings, admin review).
- [ ] Written permission from Global Records for "Visele".
- [ ] Confirmation of the real ISRC, or acceptance of the illustrative one.
- [ ] One named demo driver and one named narrator.
