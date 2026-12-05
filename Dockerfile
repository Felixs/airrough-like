# Builds the game and serves it with nginx.
# The build stage always runs on the build machine's own platform (fast, no emulation);
# only the small nginx stage is per target platform (e.g. linux/arm64 for a Raspberry Pi).
# Base images are pinned by digest (the multi-platform index), so every build gets the same bytes. Dependabot
# (.github/dependabot.yml) proposes new digests weekly; by hand:
#   docker buildx imagetools inspect node:22-alpine   # copy the top-level "Digest"
# nginx follows its stable line (1.28).

FROM --platform=$BUILDPLATFORM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Commit id shown in the game's bug-report info
ARG BUILD_ID=""
ENV BUILD_ID=$BUILD_ID
RUN npm run build

FROM nginx:1.28-alpine@sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
