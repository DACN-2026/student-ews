#!/usr/bin/env python3
"""Build the Goose connection URL from the backend's DB_* environment."""

import os
from urllib.parse import quote


def required(name):
    value = os.environ.get(name, "")
    if not value:
        raise SystemExit(f"{name} is required")
    return value


user = quote(required("DB_USER"), safe="")
password = quote(required("DB_PASSWORD"), safe="")
host = required("DB_HOST")
port = required("DB_PORT")
name = quote(required("DB_NAME"), safe="")
print(f"postgres://{user}:{password}@{host}:{port}/{name}?sslmode=disable")
