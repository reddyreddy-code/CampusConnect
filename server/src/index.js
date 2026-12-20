import 'dotenv/config';
import http from 'node:http';
import { createApp, attachSocket } from './app.js';
import { connectDB } from './config/db.js';

const PORT = process.env.PORT || 5000;
const app = createApp();
const server = http.createServer(app);
attachSocket(server, app);

connectDB()
  .then(() => server.listen(PORT, () => console.log(`CampusConnect API listening on http://localhost:${PORT}`)))
  .catch((err) => { console.error('MongoDB connection failed:', err.message); process.exit(1); });
