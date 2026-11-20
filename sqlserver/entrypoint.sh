#!/bin/bash
# Starts SQL Server, runs each /scripts/*.sql that has not run yet (in name order),
# then keeps SQL Server running in the foreground of the container.
# The SA password comes from MSSQL_SA_PASSWORD in the run-time environment;
# it is never stored in the image.
set -uo pipefail

# Each script that ran is recorded here, so a restart never runs it twice.
# 001-schema.sql creates this table.
history_table="ProductDb.dbo.schema_history"

if [ -z "${MSSQL_SA_PASSWORD:-}" ]; then
  echo "entrypoint: MSSQL_SA_PASSWORD is not set. Pass it when you start the container (docker run -e, or an .env file with compose)." >&2
  exit 1
fi

# sqlcmd reads the password from SQLCMDPASSWORD, so it never shows up in a process list.
export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"
sql() { /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b "$@"; }

rm -f /tmp/ready
/opt/mssql/bin/sqlservr &
pid=$!

# `docker stop` sends SIGTERM to this script. Pass it on, so SQL Server shuts down cleanly.
stop_server() {
  kill -TERM "$pid" 2>/dev/null
  wait "$pid"
  exit $?
}
trap stop_server TERM INT

# Ready means: SQL Server accepts connections and every database, including one
# that already exists on the volume, can be opened. While SQL Server is still
# starting up, opening a user database fails (error 904), so we keep trying.
ready_check="DECLARE @sql nvarchar(max) = N'';
SELECT @sql += N'SELECT TOP (0) 1 FROM ' + QUOTENAME(name) + N'.sys.objects;' FROM sys.databases WHERE database_id > 4;
IF EXISTS (SELECT 1 FROM sys.databases WHERE state_desc <> 'ONLINE') RAISERROR('Databases are still starting.', 16, 1);
EXEC (@sql);"
echo "entrypoint: waiting for SQL Server and its databases to come online"
for attempt in $(seq 1 60); do
  if sql -Q "$ready_check" >/dev/null 2>&1; then
    break
  fi
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "entrypoint: SQL Server stopped while starting. If the log above mentions the password policy, choose a stronger MSSQL_SA_PASSWORD." >&2
    exit 1
  fi
  if [ "$attempt" -eq 60 ]; then
    echo "entrypoint: SQL Server and its databases were not online within 120 seconds." >&2
    kill -TERM "$pid" 2>/dev/null
    wait "$pid"
    exit 1
  fi
  sleep 2
done

for script in /scripts/*.sql; do
  name=$(basename "$script")
  if ! applied=$(sql -h -1 -W -Q "SET NOCOUNT ON; IF OBJECT_ID('$history_table') IS NULL SELECT 0 ELSE SELECT COUNT(*) FROM $history_table WHERE script = N'$name';" 2>&1); then
    echo "entrypoint: could not read $history_table: $applied" >&2
    echo "entrypoint: stopping SQL Server." >&2
    kill -TERM "$pid" 2>/dev/null
    wait "$pid"
    exit 1
  fi
  if [ "$applied" = "1" ]; then
    echo "entrypoint: $name already applied, skipping"
    continue
  fi
  echo "entrypoint: applying $name"
  if ! sql -i "$script" || ! sql -Q "SET NOCOUNT ON; INSERT INTO $history_table (script) VALUES (N'$name');"; then
    echo "entrypoint: $name failed; stopping SQL Server." >&2
    kill -TERM "$pid" 2>/dev/null
    wait "$pid"
    exit 1
  fi
done

# The compose healthcheck looks for this file: the server is up and the scripts have run.
touch /tmp/ready
echo "entrypoint: database is ready"

wait "$pid"
