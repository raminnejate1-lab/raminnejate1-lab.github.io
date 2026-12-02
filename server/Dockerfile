FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production

COPY . .

ENV PORT=8080
EXPOSE 8080

CMD ["node", "server.js"]
