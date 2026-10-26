#!/bin/bash
# Double-click to play: starts a tiny local web server and opens the game.
cd "$(dirname "$0")"
(sleep 1 && open "http://localhost:8123") &
python3 serve.py 8123
