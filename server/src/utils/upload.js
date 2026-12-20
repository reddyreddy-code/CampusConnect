import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ApiError } from './helpers.js';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const uploadsRoot = path.join(serverRoot, 'uploads');

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

export const AUDIO_MIMES = new Set([
  'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave',
  'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/flac', 'audio/3gpp', 'audio/amr',
]);
export const uploadAudio = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const mime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    if (AUDIO_MIMES.has(mime) || mime.startsWith('audio/')) return cb(null, true);
    return cb(new ApiError(400, 'Invalid audio file type'));
  },
});

const extFor = (file) => {
  const fromName = path.extname(file.originalname || '').toLowerCase();
  if (/^\.[a-z0-9]{1,5}$/.test(fromName)) return fromName;
  const map = { 'audio/webm': '.webm', 'audio/ogg': '.ogg', 'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/mp4': '.m4a', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };
  return map[(file.mimetype || '').split(';')[0]] || '.bin';
};

async function tryCloudinary(file, folder) {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) return null;
  const { v2: cloudinary } = await import('cloudinary');
  cloudinary.config({ cloud_name: CLOUDINARY_CLOUD_NAME, api_key: CLOUDINARY_API_KEY, api_secret: CLOUDINARY_API_SECRET });
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: `campusconnect/${folder}`, resource_type: 'auto' },
      (err, result) => (err ? reject(err) : resolve(result.secure_url)),
    );
    stream.end(file.buffer);
  });
}

/** Store an uploaded file in Cloudinary when configured, else under server/uploads/<folder>. Returns public URL path. */
export async function storeUpload(file, folder = 'misc') {
  if (!file) throw new ApiError(400, 'No file uploaded');
  const remote = await tryCloudinary(file, folder).catch(() => null);
  if (remote) return remote;
  const dir = path.join(uploadsRoot, folder);
  await fs.mkdir(dir, { recursive: true });
  const fileName = `${Date.now()}-${crypto.randomUUID()}${extFor(file)}`;
  await fs.writeFile(path.join(dir, fileName), file.buffer);
  return `/uploads/${folder}/${fileName}`;
}
