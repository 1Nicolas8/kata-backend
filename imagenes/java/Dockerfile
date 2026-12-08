FROM eclipse-temurin:21-jdk-alpine
RUN adduser -D -u 10001 sandbox && mkdir -p /work && chown sandbox:sandbox /work
WORKDIR /work
USER sandbox
