import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { VoiceMessage, ChatMessage } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, ApiError, isId } from '../utils/helpers.js';
import { uploadAudio, storeUpload, uploadsRoot, AUDIO_MIMES } from '../utils/upload.js';
import { assistantReply, normalizeLanguage } from '../utils/ai.js';

const router = Router();
const serialize = (m) => { const o = m.toObject ? m.toObject() : { ...m }; o.id = o._id; return o; };

// Accept multipart (audio file + transcript + language) or JSON transcript-only fallback.
router.post('/voice/messages', requireAuth, (req, res, next) => {
  if ((req.headers['content-type'] || '').includes('multipart/form-data')) {
    return uploadAudio.single('audio')(req, res, next);
  }
  next();
}, asyncHandler(async (req, res) => {
  const transcript = String(req.body?.transcript || req.body?.text || req.body?.message || '').trim();
  const language = normalizeLanguage(req.body?.language);
  if (!req.file && !transcript) throw new ApiError(400, 'Audio file (field: audio) or transcript is required');
  if (req.file) {
    const mime = (req.file.mimetype || '').split(';')[0].trim().toLowerCase();
    if (!AUDIO_MIMES.has(mime) && !mime.startsWith('audio/')) throw new ApiError(400, 'Invalid audio file type');
    if (!req.file.size) throw new ApiError(400, 'Audio file is empty');
  }
  let audioUrl = null;
  if (req.file) audioUrl = await storeUpload(req.file, 'voice');
  // Transcription is done by the browser/device (Web Speech API) and sent as
  // `transcript`, unless an external STT service is configured by the client.
  // The server stores audio + transcript and replies from real campus data.
  const prompt = transcript || 'Tell me about upcoming events';
  const { reply } = await assistantReply(prompt, language, req.user);
  const message = await VoiceMessage.create({
    user: req.user._id,
    audioUrl, fileName: req.file?.originalname || null,
    mimeType: req.file ? (req.file.mimetype || '').split(';')[0] : null,
    size: req.file?.size || 0,
    duration: req.body?.duration ? Number(req.body.duration) : undefined,
    transcript, language, replyText: reply, replyLanguage: language,
  });
  await ChatMessage.create([
    { user: req.user._id, role: 'user', content: transcript, language },
    { user: req.user._id, role: 'assistant', content: reply, language },
  ]);
  res.status(201).json({
    message: serialize(message), reply, replyText: reply, language, audioUrl,
  });
}));

router.get('/voice/messages', requireAuth, asyncHandler(async (req, res) => {
  const all = req.query.all === 'true' && req.user.role === 'admin';
  const filter = all ? {} : { user: req.user._id };
  const rows = await VoiceMessage.find(filter).sort({ createdAt: -1 }).limit(100);
  res.json(rows.map(serialize));
}));

router.delete('/voice/messages/:id', requireAuth, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(404, 'Voice message not found');
  const msg = await VoiceMessage.findById(req.params.id);
  if (!msg) throw new ApiError(404, 'Voice message not found');
  if (msg.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    throw new ApiError(403, 'You cannot delete another user\'s voice message');
  }
  if (msg.audioUrl?.startsWith('/uploads/')) {
    const filePath = path.join(uploadsRoot, msg.audioUrl.replace('/uploads/', ''));
    await fs.unlink(filePath).catch(() => {});
  }
  await msg.deleteOne();
  res.json({ message: 'Voice message deleted' });
}));

export default router;
