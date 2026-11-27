FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_KAKAO_MAP_JAVASCRIPT_KEY
ENV NEXT_PUBLIC_KAKAO_MAP_JAVASCRIPT_KEY=$NEXT_PUBLIC_KAKAO_MAP_JAVASCRIPT_KEY
ENV API_PROXY_TARGET=http://api:8080
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV API_PROXY_TARGET=http://api:8080
COPY package.json package-lock.json next.config.ts ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/.next-build ./.next-build
EXPOSE 3000
CMD ["npm", "run", "start", "--", "-H", "0.0.0.0"]
