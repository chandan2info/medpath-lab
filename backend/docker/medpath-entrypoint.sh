#!/bin/sh
set -eu

DATA_DIR="${MEDPATH_DATA_DIR:-/app/MedPath_Data}"
SEED_FILE="/opt/medpath-seed/Configuration/Test_Master.xlsx"
TARGET_DIR="${DATA_DIR}/Configuration"
TARGET_FILE="${TARGET_DIR}/Test_Master.xlsx"

if [ ! -f "${TARGET_FILE}" ]; then
  if [ ! -f "${SEED_FILE}" ]; then
    echo "ERROR: bundled staging catalogue seed is missing: ${SEED_FILE}" >&2
    exit 1
  fi

  mkdir -p "${TARGET_DIR}"
  cp "${SEED_FILE}" "${TARGET_FILE}"
  echo "Installed initial test catalogue at ${TARGET_FILE}"
else
  echo "Existing test catalogue found at ${TARGET_FILE}; leaving it unchanged"
fi

exec java -jar /app/medpath-backend.jar
