ARG ALPINE_VERSION=3.20
FROM alpine:${ALPINE_VERSION}

ARG BUILD_DATE=inconnue
ENV APP_ENV=production
ENV APP_MESSAGE="Image construite le ${BUILD_DATE}"

CMD ["sh", "-c", "echo Environnement : $APP_ENV ; echo $APP_MESSAGE ; cat /etc/alpine-release"]
