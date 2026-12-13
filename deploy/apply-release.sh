#!/usr/bin/env bash
set -euo pipefail
umask 077

root=$1
stage=$2
revision=$3
[[ $revision =~ ^[0-9a-f]{40}$ ]]

exec 9>"$root/deploy.lock"
flock -w 120 9

if [[ ! -e "$root/.env" ]]; then
  if [[ -n $(ss -H -ltn 'sport = :3100') ]]; then
    echo 'Cannot initialize Quorum: port 3100 is already in use.' >&2
    exit 1
  fi
  database_password=$(openssl rand -hex 24)
  auth_secret=$(openssl rand -base64 32)
  printf 'QUORUM_PORT=3100\nPOSTGRES_PASSWORD=%s\nBETTER_AUTH_SECRET=%s\nBETTER_AUTH_URL=http://localhost:3100\nSENTRY_DSN=\n' \
    "$database_password" "$auth_secret" > "$stage/initial.env"
  mv -n -- "$stage/initial.env" "$root/.env"
  unset database_password auth_secret
fi

compose() {
  local release=$1
  shift
  QUORUM_IMAGE="quorum:$release" docker compose --project-name quorum \
    --project-directory "$root" --env-file "$root/.env" \
    --file "$root/releases/$release/docker-compose.yml" "$@"
}

configure_royalty() {
  local release=$1 password
  # Operators can supply their own restricted login or explicitly disable the API.
  if grep -q '^ROYALTY_DATABASE_URL=' "$root/.env"; then
    return
  fi
  password=$(openssl rand -hex 24) || return
  compose "$release" up --detach --no-build --wait --wait-timeout 180 db || return
  compose "$release" exec -T db psql --no-psqlrc --quiet -v ON_ERROR_STOP=1 -U quorum -d quorum <<SQL || return
BEGIN;
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'quorum_royalty') THEN
    CREATE ROLE quorum_royalty NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'quorum_demo_royalty_login') THEN
    CREATE ROLE quorum_demo_royalty_login LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END \$\$;
ALTER ROLE quorum_demo_royalty_login PASSWORD '$password';
GRANT quorum_royalty TO quorum_demo_royalty_login;
COMMIT;
SQL
  install -m 600 "$root/.env" "$stage/royalty.env" || return
  {
    printf '\nROYALTY_DATABASE_URL=postgres://quorum_demo_royalty_login:%s@db:5432/quorum\n' "$password"
    if ! grep -q '^ROYALTY_DEMO=' "$root/.env"; then
      printf 'ROYALTY_DEMO=1\n'
    fi
  } >> "$stage/royalty.env" || return
  mv -f -- "$stage/royalty.env" "$root/.env"
}

start_release() {
  local release=$1 address
  # Keep the database's bind mount at a stable path between app releases.
  install -m 644 "$root/releases/$release/postgres-init.sql" "$stage/postgres-init.sql" || return
  mv -f -- "$stage/postgres-init.sql" "$root/deploy/postgres-init.sql" || return
  if [[ $release == "$revision" ]]; then
    configure_royalty "$release" || return
  fi
  compose "$release" up --detach --no-build --wait --wait-timeout 180 || return
  address=$(compose "$release" port app 3000) || return
  [[ $address == 127.0.0.1:* ]] || return
  printf 'Health check at http://%s/api/health\n' "$address"
  curl --noproxy '*' --fail --silent --show-error --max-time 10 "http://$address/api/health" || return
  printf '\n'
}

active=
previous=
state="$root/releases/state"
if [[ -f $state ]]; then
  mapfile -t deployed < "$state"
  active=${deployed[0]:-}
  previous=${deployed[1]:-}
fi

mkdir -p "$root/deploy" "$root/releases/$revision"
if [[ -f "$stage/radio.env" ]]; then
  install -m 600 "$stage/radio.env" "$stage/radio.env.install"
  mv -f -- "$stage/radio.env.install" "$root/.radio.env"
fi
install -m 600 "$stage/docker-compose.yml" "$root/releases/$revision/docker-compose.yml"
install -m 600 "$stage/deploy/postgres-init.sql" "$root/releases/$revision/postgres-init.sql"
docker image inspect "quorum:$revision" > /dev/null

if ! start_release "$revision"; then
  echo "Deployment of $revision failed." >&2
  if [[ -n $active && $active != "$revision" ]]; then
    echo "Restoring $active." >&2
    start_release "$active"
  elif [[ -z $active ]]; then
    compose "$revision" stop app
  fi
  if [[ $revision != "$active" && $revision != "$previous" ]]; then
    docker image rm "quorum:$revision" || true
  fi
  exit 1
fi

if [[ $active != "$revision" ]]; then
  printf '%s\n%s\n' "$revision" "$active" > "$stage/state"
  mv -f -- "$stage/state" "$state"
  if [[ -n $previous && $previous != "$revision" ]]; then
    docker image rm "quorum:$previous" || true
  fi
fi
echo "Deployed $revision."
