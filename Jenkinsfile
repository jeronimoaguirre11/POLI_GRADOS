// Integracion continua: en cada cambio, Jenkins descarga el codigo, corre
// las pruebas automaticas y comprueba que todas las imagenes de Docker se
// puedan construir. Si una etapa falla, las siguientes no se ejecutan.
pipeline {
  agent any
  options { timestamps() }
  environment {
    COMPOSE_PROJECT_NAME = 'poli-grados-ci'
    COMPOSE_PARALLEL_LIMIT = '3'
  }
  stages {
    stage('Checkout') {
      steps { checkout scm }
    }
    stage('Preparar entorno') {
      steps { sh 'cp -n .env.example .env || true' }
    }
    stage('Validar compose') {
      steps { sh 'docker compose config -q' }
    }
    // Pruebas del gateway (incluye GraphQL) y de los 10 microservicios. No
    // necesitan Docker ni base de datos. Requiere Node.js en el agente (lo
    // instala Jenkins/Dockerfile).
    stage('Pruebas') {
      steps { sh './scripts/probar-todo.sh' }
    }
    stage('Build de imágenes') {
      steps {
        retry(2) { sh 'docker compose build' }
      }
    }
  }
}
