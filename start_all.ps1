$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "Starting Dharti Agri Rentals Backend (FastAPI :8000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000"

Start-Sleep -Seconds 2
Write-Host "Starting Dharti Agri Rentals Frontend (Next.js :3000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; npm run dev"

Write-Host "Open http://localhost:3000 in your browser!" -ForegroundColor Yellow
