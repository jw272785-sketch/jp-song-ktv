import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleResolveYoutube } from '../server/handlers.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleResolveYoutube(req, res);
}
