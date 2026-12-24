FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY data ./data
COPY game ./game
COPY server ./server
COPY web ./web
ENV NODE_ENV=production DATA_DIR=/data
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
