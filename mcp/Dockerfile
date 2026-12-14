# tobler-mcp's engine (B6): Node, Tobler's core and the private skills. Built by wrangler from the repo's root
# (image_build_context in mcp/wrangler.toml), with pushpingeo/tobler-skills checked out and bundled at worker/private.
FROM node:22-slim
WORKDIR /app
COPY package.json ./
COPY js ./js
COPY catalogue ./catalogue
COPY data/ref ./data/ref
COPY skills ./skills
COPY scripts/private-skills.mjs scripts/atlas-client.mjs scripts/firms-client.mjs scripts/historic-maps-client.mjs ./scripts/
COPY worker/private/package.json ./worker/private/
COPY worker/private/src ./worker/private/src
COPY worker/private/dist ./worker/private/dist
# mcp/release.json: which version the image is (H6), written by mcp-deploy.yml; the [n] lets a local build go without it.
COPY mcp/engine.mjs mcp/server.mjs mcp/replies.mjs mcp/release.jso[n] ./mcp/
ENV NODE_ENV=production
EXPOSE 8080
USER node
CMD ["node", "--max-old-space-size=3072", "mcp/server.mjs"]
