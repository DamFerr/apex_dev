# Apex backend (services/api): Fastify API + data collector in one process. Needs Node 22 (built-in node:sqlite).
FROM node:22-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    DB_PATH=/data/apex.db
RUN npm install -g pnpm
WORKDIR /app
# The workspace is copied whole (see .dockerignore) so the lockfile matches; only the API and what it uses are installed.
COPY . .
# NODE_ENV=production would skip devDependencies, and tsx (which runs the TypeScript sources) is one of them.
RUN NODE_ENV=development pnpm install --frozen-lockfile --filter "@apex/api..." \
 && mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["pnpm", "--filter", "@apex/api", "start"]
