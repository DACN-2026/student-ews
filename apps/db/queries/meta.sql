-- name: CurrentDatabase :one
SELECT current_database()::text;
