@echo off
echo Iniciando BTC Portfolio en http://localhost:8888
start /B powershell -NoProfile -Command "Start-Sleep 2; Start-Process 'http://localhost:8888'"
python server.py 8888
