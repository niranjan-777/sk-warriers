FROM node:22-slim

WORKDIR /repo

# Install dependencies for both frontend (app) and backend (server)
COPY package.json ./
COPY app/package.json app/package-lock.json ./app/
COPY server/package.json server/package-lock.json ./server/
RUN npm --prefix app ci && npm --prefix server ci

# Copy full source (including default data & active uploads)
COPY . .

# Build frontend static bundle and backend TypeScript server
RUN npm --prefix app run build && npm --prefix server run build

# Run from server/ so ../app/dist, ./data, and ./uploads resolve cleanly
WORKDIR /repo/server
ENV NODE_ENV=production
EXPOSE 3001

CMD ["node", "dist/index.js"]
