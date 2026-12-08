FROM node:26-alpine AS build
WORKDIR /app
COPY client/package.json client/package-lock.json ./client/
RUN npm --prefix client ci --no-audit --no-fund
COPY client ./client
COPY shared ./shared
RUN npm --prefix client run build

FROM nginx:stable-alpine AS runtime
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist /usr/share/nginx/html
EXPOSE 80
