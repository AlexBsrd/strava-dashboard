FROM node:22-alpine AS builder
WORKDIR /app
ENV PUPPETEER_SKIP_DOWNLOAD=1 NG_CLI_ANALYTICS=false
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Valeurs intégrées au JavaScript, donc publiques : ne jamais ajouter de secret ici
ARG STRAVA_CLIENT_ID
ARG REDIRECT_URI
ARG API_URL
ARG API_KEY
ARG IS_PRODUCTION=true
# Chemin de l'application ; /apercu/ pour tester une branche à côté de la production
ARG BASE_HREF=/
RUN npm run build:prod -- --base-href "$BASE_HREF"

FROM nginx:alpine
COPY --from=builder /app/dist/strava-dashboard/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
