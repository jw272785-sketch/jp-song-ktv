import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleSearchLyrics } from '../server/handlers.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleSearchLyrics(req, res);
}
