import type { Plugin } from 'vite';
import {
  handleParseLyrics,
  handleResolveYoutube,
  handleSearchLyrics,
} from './handlers';

export function ktvApiPlugin(): Plugin {
  return {
    name: 'ktv-api-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = req.url || '';
        if (reqUrl.startsWith('/api/resolve-youtube')) {
          await handleResolveYoutube(req, res);
          return;
        }
        if (reqUrl.startsWith('/api/parse-lyrics')) {
          await handleParseLyrics(req, res);
          return;
        }
        if (reqUrl.startsWith('/api/search-lyrics')) {
          await handleSearchLyrics(req, res);
          return;
        }
        next();
      });
    },
  };
}
