FROM node:26.15.1-alpine
# docker CLI and compose for the runner; build tools in case better-sqlite3 has no musl prebuild
RUN apk add --no-cache docker-cli docker-cli-compose python3 make g++ tzdata
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx next build
ENV TZ=America/Sao_Paulo NODE_ENV=production
CMD ["npm", "start"]
