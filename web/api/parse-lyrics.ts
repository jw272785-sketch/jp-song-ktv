import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleParseLyrics } from '../server/handlers.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleParseLyrics(req, res);
}
