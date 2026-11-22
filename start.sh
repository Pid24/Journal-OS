#!/bin/bash
cd "$(dirname "$0")"

# Check if dependencies are installed, install if needed
if ! python3 -c "import fastapi, uvicorn, yaml, httpx, bs4, aiofiles" 2>/dev/null; then
    echo "Installing required dependencies..."
    pip3 install -r requirements.txt --break-system-packages -q 2>/dev/null || pip3 install -r requirements.txt -q
fi

# If port 8000 is occupied by an old process, free it cleanly
OLD_PID=$(lsof -ti :8000 2>/dev/null)
if [ -n "$OLD_PID" ]; then
    kill -9 $OLD_PID 2>/dev/null
    sleep 0.5
fi

echo "Starting Journaling OS on http://127.0.0.1:8000 ..."
python3 app.py
