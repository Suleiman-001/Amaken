#!/usr/bin/env bash
# Generates every secret for a FRESH cluster into k8s/secrets/ (git-ignored).
set -euo pipefail
cd "$(dirname "$0")"

# New passwords would not match the users already inside an existing database.
if [ -e secrets/mongo.env ]; then
  echo "k8s/secrets/ already exists, refusing to overwrite (that would orphan existing DB users)" >&2
  exit 1
fi

mkdir -p secrets
umask 077                       # every file created below is owner-only (600) from the start

rand() { openssl rand -hex "$1"; }
ec_keypair() {                  # $1 = name → secrets/$1-private.pem + secrets/$1-public.pem
  openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "secrets/$1-private.pem"
  openssl pkey -in "secrets/$1-private.pem" -pubout -out "secrets/$1-public.pem"
}

ROOT_PW=$(rand 24)
AUTH_DB_PW=$(rand 24)
RESV_DB_PW=$(rand 24)
REDIS_PW=$(rand 24)

cat > secrets/mongo.env <<EOF
MONGO_INITDB_ROOT_USERNAME=root
MONGO_INITDB_ROOT_PASSWORD=$ROOT_PW
MONGO_AUTH_PASSWORD=$AUTH_DB_PW
MONGO_RESERVATIONS_PASSWORD=$RESV_DB_PW
EOF

cat > secrets/auth.env <<EOF
DB_URL=mongodb://amaken_auth:$AUTH_DB_PW@mongo-0.mongo:27017/amaken_auth?replicaSet=rs0
REDIS_URL=redis://:$REDIS_PW@redis:6379
EOF

cat > secrets/reservations.env <<EOF
DB_URL=mongodb://amaken_reservations:$RESV_DB_PW@mongo-0.mongo:27017/amaken_reservations?replicaSet=rs0
REDIS_URL=redis://:$REDIS_PW@redis:6379
EOF

cat > secrets/redis.env <<EOF
REDIS_PASSWORD=$REDIS_PW
EOF

# Commands run OUTSIDE the heredocs above, so they actually execute
openssl rand -base64 756 > secrets/mongo-keyfile   # replica set members authenticate with this
ec_keypair jwt                                      # user tokens: private key → auth only
ec_keypair svc-reservations                         # reservations' identity: private key → reservations only

cat <<'NEXT'
Generated k8s/secrets/. Create the objects (namespace first):
  kubectl -n amaken create secret generic mongo-credentials    --from-env-file=secrets/mongo.env
  kubectl -n amaken create secret generic mongo-keyfile        --from-file=keyfile=secrets/mongo-keyfile
  kubectl -n amaken create secret generic redis-credentials    --from-env-file=secrets/redis.env
  kubectl -n amaken create secret generic auth-secrets         --from-env-file=secrets/auth.env
  kubectl -n amaken create secret generic reservations-secrets --from-env-file=secrets/reservations.env
  kubectl -n amaken create secret generic jwt-signing-key      --from-file=jwt-private.pem=secrets/jwt-private.pem
  kubectl -n amaken create configmap      jwt-public-key       --from-file=jwt-public.pem=secrets/jwt-public.pem
  kubectl -n amaken create secret generic svc-reservations-key --from-file=svc-reservations-private.pem=secrets/svc-reservations-private.pem
  kubectl -n amaken create configmap      svc-reservations-public-key --from-file=svc-reservations-public.pem=secrets/svc-reservations-public.pem
NEXT
