@echo off
setlocal enabledelayedexpansion
title KIYIM POS - Tizimni Ishga Tushirish
color 0A

:: Loyiha root katalogiga o'tish
cd /d "%~dp0"

echo ===================================================
echo           KIYIM POS - ISHGA TUSHIRISH
echo ===================================================
echo.

:: 1. Logs papkasini ta'minlash
if not exist "logs" mkdir "logs"

:: 2. 3000-port bandligini tekshirish
set PORT_BUSY=0
set BUSY_PID=
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3000 ^| findstr LISTENING') do (
    set PORT_BUSY=1
    set BUSY_PID=%%a
)

if "!PORT_BUSY!"=="1" (
    echo [TEKSHIRUV] 3000-port band (PID: !BUSY_PID!).
    echo Server holati (Healthcheck) tekshirilmoqda...
    powershell -NoProfile -Command "$ErrorActionPreference='SilentlyContinue'; try { $r = Invoke-WebRequest -Uri 'http://localhost:3000' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -in 200,302,307,308) { exit 0 } else { exit 1 } } catch { exit 1 }"
    if !ERRORLEVEL! EQU 0 (
        echo [INFO] KIYIM POS allaqachon ishlab turibdi (Port 3000). Yangi server ochilmaydi.
        echo Brauzer oynasi ochilmoqda...
        goto OPEN_BROWSER
    ) else (
        echo.
        echo ===================================================
        echo [XATO] 3000-port boshqa dastur tomonidan egallangan! (PID: !BUSY_PID!)
        echo ===================================================
        echo KIYIM POS ishga tusha olmaydi, chunki 3000-port boshqa dasturga tegishli.
        echo Xavfsizlik yuzasidan begona dasturlar majburan o'chirilmaydi.
        echo Iltimos, 3000-portdagi boshqa dasturni yoping va qayta urinib ko'ring.
        pause
        exit /b 1
    )
)

:: 3. Serverni orqa fonda ishga tushirish va log yozish
echo [1/3] Server ishga tushirilmoqda (npm start)...
if exist "logs\server.log" (
    copy /y "logs\server.log" "logs\server.prev.log" >nul 2>&1
)
echo [%DATE% %TIME%] KIYIM POS Server ishga tushirilmoqda... > "logs\server.log"
start /min "KIYIM POS SERVER ENGINE" cmd /c "npm start >> logs\server.log 2>&1"

:: 4. HTTP Healthcheck kutish (Maksimal 30 soniya)
echo [2/3] Server tayyor bo'lishi kutilmoqda (Healthcheck)...
set RETRIES=0
:WAIT_LOOP
timeout /t 2 /nobreak >nul
set /a RETRIES+=1

powershell -NoProfile -Command "$ErrorActionPreference='SilentlyContinue'; try { $r = Invoke-WebRequest -Uri 'http://localhost:3000' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -in 200,302,307,308) { exit 0 } else { exit 1 } } catch { exit 1 }"
if !ERRORLEVEL! EQU 0 (
    echo [MUVAFFAQIYAT] Server tayyor bo'ldi (HTTP 200/302 OK)!
    goto OPEN_BROWSER
)

if !RETRIES! GEQ 15 (
    echo.
    echo ===================================================
    echo [KRITIK XATO] Server 30 soniya ichida javob bermadi!
    echo ===================================================
    echo Server logidagi so'nggi ma'lumotlar:
    powershell -NoProfile -Command "if (Test-Path 'logs\server.log') { Get-Content 'logs\server.log' -Tail 20 }"
    echo.
    echo Administratorga murojaat qiling!
    pause
    exit /b 1
)
goto WAIT_LOOP

:: 5. Brauzerni App rejimida ochish
:OPEN_BROWSER
echo [3/3] Kassa oynasi ochilmoqda...

:: Google Chrome
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=http://localhost:3000
    exit /b 0
)
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" --app=http://localhost:3000
    exit /b 0
)
if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
    start "" "%LocalAppData%\Google\Chrome\Application\chrome.exe" --app=http://localhost:3000
    exit /b 0
)

:: Microsoft Edge (Fallback 1)
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=http://localhost:3000
    exit /b 0
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app=http://localhost:3000
    exit /b 0
)

:: Standart brauzer (Fallback 2)
start http://localhost:3000
exit /b 0
