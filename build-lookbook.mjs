import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ffmpeg = process.argv[2] ?? 'ffmpeg';
const assets = fileURLToPath(new URL('./docs/assets/', import.meta.url));
const run = promisify(execFile);
const frameRate = 24;

const films = [
  {
    name: 'casablanca',
    shots: [
      { image: 'studio', seconds: 4, zoom: 1.10, position: [.44, .34] },
      { image: 'hero', seconds: 4, zoom: 1.16, position: [.86, .43] },
      { image: 'editorial-night', seconds: 5, zoom: 1.11, position: [.67, .43], pullBack: true },
    ],
  },
  {
    name: 'heure-bleue',
    shots: [
      { image: 'editorial-night', seconds: 5, zoom: 1.17, position: [.70, .36] },
      { image: 'editorial-night', seconds: 4, zoom: 1.39, position: [.67, .28], pullBack: true },
      { image: 'editorial-night', seconds: 4, zoom: 1.12, position: [.52, .46] },
    ],
  },
  {
    name: 'ivoire',
    shots: [
      { image: 'editorial-detail', seconds: 4, zoom: 1.17, position: [.43, .28] },
      { image: 'editorial-detail', seconds: 4, zoom: 1.44, position: [.62, .57], pullBack: true },
      { image: 'studio', seconds: 4, zoom: 1.10, position: [.34, .38] },
    ],
  },
];

async function command(args) {
  await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { cwd: assets, windowsHide: true });
}

function frameShot(shot, index) {
  const frames = shot.seconds * frameRate;
  const ease = `(0.5-0.5*cos(PI*on/${frames - 1}))`;
  const movement = shot.pullBack ? `(1-${ease})` : ease;
  const baseline = shot.pullBack ? '1.08' : '1.01';
  const zoom = `${baseline}+(${shot.zoom}-${baseline})*${movement}`;
  const [x, y] = shot.position;
  return `[${index}:v]scale=3200:1800:force_original_aspect_ratio=increase,crop=3200:1800,zoompan=z='${zoom}':x='(iw-iw/zoom)*${x}':y='(ih-ih/zoom)*${y}':d=${frames}:s=960x540:fps=${frameRate},setsar=1,format=yuv420p[s${index}]`;
}

for (const { name, shots } of films) {
  const duration = shots.reduce((total, shot) => total + shot.seconds, 0);
  const inputs = shots.flatMap(shot => ['-i', `${shot.image}.jpg`]);
  const streams = shots.map((_, index) => `[s${index}]`).join('');
  const filters = [
    ...shots.map(frameShot),
    `${streams}concat=n=${shots.length}:v=1:a=0,fade=t=in:d=0.35,fade=t=out:st=${duration - 0.45}:d=0.45[v]`,
  ].join(';');
  await command([...inputs, '-filter_complex_threads', '1', '-filter_complex', filters, '-map', '[v]', '-an',
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `film-${name}.mp4`]);
  await command(['-ss', '1', '-i', `film-${name}.mp4`, '-vf', 'scale=720:404', '-frames:v', '1', '-q:v', '3', `film-${name}.jpg`]);
  console.log(`film-${name}.mp4 · ${duration} s`);
}
