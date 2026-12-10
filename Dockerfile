FROM node:24-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY vite.config.mjs index.html ./
COPY public ./public
COPY src ./src
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build && node --input-type=module -e 'import {writeFileSync} from "node:fs"; import {normalizeApiBase} from "./src/api-base.js"; const base = normalizeApiBase(process.env.VITE_API_BASE_URL); const origin = base.startsWith("https:") ? new URL(base).origin : ""; writeFileSync("/tmp/api-origin.conf", "set $api_origin \"" + origin + "\";\n");'

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /tmp/api-origin.conf /etc/nginx/api-origin.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
