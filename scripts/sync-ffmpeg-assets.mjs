import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const rootDir = process.cwd();
const publicDir = path.join(rootDir, 'public', 'ffmpeg');

const filesToCopy = [
  {
    source: path.join(rootDir, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm', 'ffmpeg-core.js'),
    target: path.join(publicDir, 'ffmpeg-core.js'),
  },
  {
    source: path.join(rootDir, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm', 'ffmpeg-core.wasm'),
    target: path.join(publicDir, 'ffmpeg-core.wasm'),
  },
  {
    source: path.join(rootDir, 'node_modules', '@ffmpeg', 'ffmpeg', 'dist', 'esm', 'worker.js'),
    target: path.join(publicDir, 'worker.js'),
  },
  {
    source: path.join(rootDir, 'node_modules', '@ffmpeg', 'ffmpeg', 'dist', 'esm', 'const.js'),
    target: path.join(publicDir, 'const.js'),
  },
  {
    source: path.join(rootDir, 'node_modules', '@ffmpeg', 'ffmpeg', 'dist', 'esm', 'errors.js'),
    target: path.join(publicDir, 'errors.js'),
  },
];

await mkdir(publicDir, { recursive: true });

await Promise.all(filesToCopy.map(({ source, target }) => copyFile(source, target)));

console.log(`Synced ffmpeg assets to ${path.relative(rootDir, publicDir)}`);
