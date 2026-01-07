@echo off
echo Starting Visualizer Suite...

start "Web Server (Vite)" cmd /c "cd visualizer && npm run dev"
start "Python Bridge (Renderer)" cmd /c "cd python_visualizer && python bridge.py"

echo.
echo Links:
echo Web App: http://localhost:3000
echo Python Bridge: http://localhost:5000
echo.
echo Done! Keep these terminal windows open while working.
pause
