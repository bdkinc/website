FROM node:24-alpine
WORKDIR /app
COPY src/ ./src/
USER node
EXPOSE 8787
CMD ["node", "src/server.mjs"]
