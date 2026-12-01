FROM jenkins/jenkins:lts-jdk21
USER root
# Docker CLI + Compose: para construir las imagenes del proyecto con el
# Docker del equipo (se monta /var/run/docker.sock en docker-compose.jenkins.yml).
RUN apt-get update && apt-get install -y ca-certificates curl gnupg \
 && install -m 0755 -d /etc/apt/keyrings \
 && curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo $VERSION_CODENAME) stable" > /etc/apt/sources.list.d/docker.list \
 && apt-get update && apt-get install -y docker-ce-cli docker-compose-plugin \
 && rm -rf /var/lib/apt/lists/*
# Node.js 22 (la misma version de las imagenes de los servicios): para correr
# las pruebas automaticas (scripts/probar-todo.sh) en la etapa "Pruebas".
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
 && apt-get install -y nodejs \
 && rm -rf /var/lib/apt/lists/*
USER jenkins
