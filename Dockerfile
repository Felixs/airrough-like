# Builds the game and serves it with nginx.
# The build stage always runs on the build machine's own platform (fast, no emulation);
# only the small nginx stage is per target platform (e.g. linux/arm64 for a Raspberry Pi).
# Base images are pinned by digest (the multi-platform index), so every build gets the same bytes. Dependabot
# (.github/dependabot.yml) proposes new digests weekly; by hand:
#   docker buildx imagetools inspect node:22-alpine   # copy the top-level "Digest"
# nginx follows its stable line (1.28).

FROM --platform=$BUILDPLATFORM node:22-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Commit id shown in the game's bug-report info
ARG BUILD_ID=""
ENV BUILD_ID=$BUILD_ID
RUN npm run build

FROM nginx:1.31-alpine@sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
