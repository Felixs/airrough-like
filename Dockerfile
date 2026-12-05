# Builds the game and serves it with nginx.
# The build stage always runs on the build machine's own platform (fast, no emulation);
# only the small nginx stage is per target platform (e.g. linux/arm64 for a Raspberry Pi).
# Base images are pinned by digest (the multi-platform index), so every build gets the same bytes. To update one:
#   docker buildx imagetools inspect node:22-alpine   # copy the top-level "Digest"

FROM --platform=$BUILDPLATFORM node:22-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Commit id shown in the game's bug-report info
ARG BUILD_ID=""
ENV BUILD_ID=$BUILD_ID
RUN npm run build

FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
